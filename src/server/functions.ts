import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';
import { and, asc, count, desc, eq, gte, isNull, lt, ne } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { getAuth } from '../lib/auth';
import { encryptSecret } from '../lib/crypto';
import { formatIcsCalendarEvent, parseCalendarEvents } from '../lib/ics';
import { sendMailboxMessage, testMailboxConnection } from '../lib/mail';
import { db } from '../db';
import {
  agentRuns,
  calendarEvents,
  emails,
  issueComments,
  issues,
  mailboxes,
  meetings,
  projects,
  teams,
  user,
  workspaceMembers,
  workspaces,
} from '../db/schema';
import { enqueueMailboxSync, enqueueMeetingBrief, enqueueTranscriptExtraction } from '../workers/queue';

type Context = {
  userId: string;
  workspaceId: string;
  role: string;
  userName: string;
  workspaceName: string;
  workspaceSlug: string;
};

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function safeProject(project: typeof projects.$inferSelect, issueCount = 0) {
  return {
    id: project.id,
    key: project.key,
    name: project.name,
    description: project.description,
    status: project.status,
    defaultView: project.defaultView,
    teamId: project.teamId,
    startDate: iso(project.startDate),
    targetDate: iso(project.targetDate),
    issueCount,
  };
}

async function safeProjects(rows: (typeof projects.$inferSelect)[], workspaceId: string) {
  const counts = await db
    .select({ projectId: issues.projectId, total: count() })
    .from(issues)
    .where(eq(issues.workspaceId, workspaceId))
    .groupBy(issues.projectId);
  const countByProject = new Map(counts.flatMap(row => (row.projectId ? [[row.projectId, Number(row.total)] as const] : [])));
  return rows.map(row => safeProject(row, countByProject.get(row.id) || 0));
}

function safeIssue(issue: typeof issues.$inferSelect, assigneeName: string | null = null) {
  return {
    id: issue.id,
    identifier: issue.identifier,
    projectId: issue.projectId,
    title: issue.title,
    description: issue.description,
    status: issue.status,
    priority: issue.priority,
    assigneeId: issue.assigneeId,
    assigneeName: assigneeName || issue.assigneeName || null,
    dueDate: iso(issue.dueDate),
    sourceType: issue.sourceType,
    position: issue.position,
    createdAt: iso(issue.createdAt)!,
    updatedAt: iso(issue.updatedAt)!,
  };
}

function safeEvent(event: typeof calendarEvents.$inferSelect) {
  return {
    id: event.id,
    projectId: event.projectId,
    kind: event.kind,
    title: event.title,
    description: event.description,
    locationOrLink: event.locationOrLink,
    timezone: event.timezone,
    startTime: iso(event.startTime)!,
    endTime: iso(event.endTime)!,
  };
}

async function requireContext(workspaceId?: string): Promise<Context> {
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() });
  const sessionUser = session?.user;
  if (!sessionUser?.id) throw new Error('You need to sign in to continue.');

  const filters = [eq(workspaceMembers.userId, sessionUser.id)];
  if (workspaceId) filters.push(eq(workspaceMembers.workspaceId, workspaceId));
  let [membership] = await db
    .select({ membership: workspaceMembers, workspace: workspaces })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(and(...filters))
    .limit(1);

  // Give a new account a private default workspace on its first authenticated request.
  if (!membership && !workspaceId) {
    const slug = `zyt-${sessionUser.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)}`;
    await db
      .insert(workspaces)
      .values({ id: randomUUID(), name: `${sessionUser.name || 'My'} Workspace`, slug })
      .onConflictDoNothing();
    const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
    if (workspace) {
      await db
        .insert(workspaceMembers)
        .values({
          id: randomUUID(),
          workspaceId: workspace.id,
          userId: sessionUser.id,
          role: 'owner',
          joinedAt: new Date(),
        })
        .onConflictDoNothing();
      [membership] = await db
        .select({ membership: workspaceMembers, workspace: workspaces })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
        .where(and(eq(workspaceMembers.userId, sessionUser.id), eq(workspaceMembers.workspaceId, workspace.id)))
        .limit(1);
    }
  }

  if (!membership) throw new Error('You do not have access to this workspace.');
  return {
    userId: sessionUser.id,
    userName: sessionUser.name || sessionUser.email,
    workspaceId: membership.workspace.id,
    workspaceName: membership.workspace.name,
    workspaceSlug: membership.workspace.slug,
    role: membership.membership.role,
  };
}

function requireAdmin(context: Context) {
  if (context.role !== 'owner' && context.role !== 'admin') {
    throw new Error('Workspace owner or admin access is required.');
  }
}

function validateTitle(title: string) {
  const value = title.trim();
  if (!value || value.length > 240) throw new Error('Enter a title with 1 to 240 characters.');
  return value;
}

export const getOverviewFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [projectRows, myIssueRows, eventRows, openCount, overdueCount, completedCount] = await Promise.all([
    db.select().from(projects).where(eq(projects.workspaceId, context.workspaceId)).orderBy(asc(projects.name)),
    db
      .select()
      .from(issues)
      .where(and(eq(issues.workspaceId, context.workspaceId), eq(issues.assigneeId, context.userId), ne(issues.status, 'done')))
      .orderBy(asc(issues.dueDate), desc(issues.updatedAt))
      .limit(12),
    db
      .select()
      .from(calendarEvents)
      .where(and(eq(calendarEvents.workspaceId, context.workspaceId), gte(calendarEvents.startTime, now)))
      .orderBy(asc(calendarEvents.startTime))
      .limit(8),
    db.select({ value: count() }).from(issues).where(and(eq(issues.workspaceId, context.workspaceId), ne(issues.status, 'done'))),
    db
      .select({ value: count() })
      .from(issues)
      .where(and(eq(issues.workspaceId, context.workspaceId), ne(issues.status, 'done'), lt(issues.dueDate, now))),
    db
      .select({ value: count() })
      .from(issues)
      .where(and(eq(issues.workspaceId, context.workspaceId), eq(issues.status, 'done'), gte(issues.updatedAt, weekAgo))),
  ]);
  const events = eventRows.map(safeEvent);
  const dueIssues = await db
    .select()
    .from(issues)
    .where(and(eq(issues.workspaceId, context.workspaceId), ne(issues.status, 'done'), gte(issues.dueDate, now)))
    .orderBy(asc(issues.dueDate))
    .limit(8);
  const upcomingEvents = [
    ...events,
    ...dueIssues.map(issue => {
      const due = new Date(issue.dueDate!);
      return {
        id: `deadline-${issue.id}`,
        projectId: issue.projectId,
        kind: 'deadline',
        title: issue.title,
        description: `Due ${issue.identifier}`,
        locationOrLink: null,
        timezone: null,
        startTime: due.toISOString(),
        endTime: new Date(due.getTime() + 30 * 60 * 1000).toISOString(),
      };
    }),
  ]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .slice(0, 8);
  return {
    workspace: { id: context.workspaceId, name: context.workspaceName, slug: context.workspaceSlug },
    projects: await safeProjects(projectRows, context.workspaceId),
    myIssues: myIssueRows.map(row => safeIssue(row)),
    upcomingEvents,
    counts: {
      openIssues: Number(openCount[0]?.value || 0),
      overdue: Number(overdueCount[0]?.value || 0),
      completedThisWeek: Number(completedCount[0]?.value || 0),
    },
  };
});

export const getProjectsFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db.select().from(projects).where(eq(projects.workspaceId, context.workspaceId)).orderBy(asc(projects.name));
  return safeProjects(rows, context.workspaceId);
});

export const getProjectFn = createServerFn({ method: 'GET' })
  .validator((data: { projectId: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, data.projectId), eq(projects.workspaceId, context.workspaceId)))
      .limit(1);
    if (!row) throw new Error('Project not found.');
    return (await safeProjects([row], context.workspaceId))[0];
  });

export const getProjectIssuesFn = createServerFn({ method: 'GET' })
  .validator((data: { projectId: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const rows = await db
      .select()
      .from(issues)
      .where(and(eq(issues.workspaceId, context.workspaceId), eq(issues.projectId, data.projectId)))
      .orderBy(asc(issues.position), desc(issues.updatedAt));
    return rows.map(row => safeIssue(row));
  });

export const getMyIssuesFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db
    .select()
    .from(issues)
    .where(and(eq(issues.workspaceId, context.workspaceId), eq(issues.assigneeId, context.userId)))
    .orderBy(asc(issues.dueDate), desc(issues.updatedAt));
  return rows.map(row => safeIssue(row));
});

export const createIssueFn = createServerFn({ method: 'POST' })
  .validator((data: { projectId?: string | null; title: string; description?: string; priority?: string; status?: string; dueDate?: string | null }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const title = validateTitle(data.title);
    let projectKey = 'ZYT';
    if (data.projectId) {
      const [project] = await db
        .select({ id: projects.id, key: projects.key })
        .from(projects)
        .where(and(eq(projects.id, data.projectId), eq(projects.workspaceId, context.workspaceId)))
        .limit(1);
      if (!project) throw new Error('Project not found.');
      projectKey = project.key;
    }
    const now = new Date();
    const [created] = await db
      .insert(issues)
      .values({
        id: randomUUID(),
        workspaceId: context.workspaceId,
        projectId: data.projectId || null,
        identifier: `${projectKey}-${randomUUID().slice(0, 8).toUpperCase()}`,
        title,
        description: data.description?.slice(0, 10000) || null,
        status: data.status || 'todo',
        priority: data.priority || 'medium',
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        sourceType: 'manual',
        position: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return safeIssue(created);
  });

export const updateIssueFn = createServerFn({ method: 'POST' })
  .validator((data: { id: string; title?: string; description?: string | null; status?: string; priority?: string; assigneeId?: string | null; dueDate?: string | null; position?: number }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const patch: Partial<typeof issues.$inferInsert> = { updatedAt: new Date() };
    if (data.title !== undefined) patch.title = validateTitle(data.title);
    if (data.description !== undefined) patch.description = data.description?.slice(0, 10000) || null;
    if (data.status !== undefined) patch.status = data.status;
    if (data.priority !== undefined) patch.priority = data.priority;
    if (data.assigneeId !== undefined) {
      if (data.assigneeId) {
        const [member] = await db
          .select({ id: workspaceMembers.userId, name: user.name })
          .from(workspaceMembers)
          .innerJoin(user, eq(user.id, workspaceMembers.userId))
          .where(and(eq(workspaceMembers.workspaceId, context.workspaceId), eq(workspaceMembers.userId, data.assigneeId)))
          .limit(1);
        if (!member) throw new Error('Assignee must be a member of this workspace.');
        patch.assigneeName = member.name;
      } else {
        patch.assigneeName = null;
      }
      patch.assigneeId = data.assigneeId;
    }
    if (data.dueDate !== undefined) patch.dueDate = data.dueDate ? new Date(data.dueDate) : null;
    if (data.position !== undefined) patch.position = Math.max(0, Math.floor(data.position));
    const [updated] = await db
      .update(issues)
      .set(patch)
      .where(and(eq(issues.id, data.id), eq(issues.workspaceId, context.workspaceId)))
      .returning();
    if (!updated) throw new Error('Issue not found.');
    return safeIssue(updated);
  });

export const getInboxFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db
    .select({ email: emails, mailboxLabel: mailboxes.label })
    .from(emails)
    .innerJoin(mailboxes, and(eq(mailboxes.id, emails.mailboxId), eq(mailboxes.workspaceId, context.workspaceId)))
    .orderBy(desc(emails.receivedAt))
    .limit(100);
  return rows.map(({ email, mailboxLabel }) => ({
    id: email.id,
    mailboxId: email.mailboxId,
    mailboxLabel,
    messageId: email.messageId,
    subject: email.subject,
    fromAddress: email.fromAddress,
    toAddresses: email.toAddresses,
    bodyText: email.bodyText?.slice(0, 12000) || null,
    hasIcsInvite: email.hasIcsInvite,
    triageCategory: email.triageCategory,
    draftReply: email.draftReply,
    linkedIssueId: email.linkedIssueId,
    linkedMeetingId: email.linkedMeetingId,
    receivedAt: iso(email.receivedAt)!,
  }));
});

export const triageEmailFn = createServerFn({ method: 'POST' })
  .validator((data: { emailId: string; action: 'create_issue' | 'draft_reply' | 'dismiss' }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const [record] = await db
      .select({ email: emails, mailbox: mailboxes })
      .from(emails)
      .innerJoin(mailboxes, and(eq(mailboxes.id, emails.mailboxId), eq(mailboxes.workspaceId, context.workspaceId)))
      .where(eq(emails.id, data.emailId))
      .limit(1);
    if (!record) throw new Error('Email not found.');
    if (data.action === 'draft_reply' && !record.email.draftReply) {
      throw new Error('There is no saved reply draft for this email yet.');
    }
    if (data.action === 'create_issue' && !record.email.linkedIssueId) {
      const [issue] = await db
        .insert(issues)
        .values({
          id: randomUUID(),
          workspaceId: context.workspaceId,
          projectId: record.mailbox.projectId,
          identifier: `ZYT-${randomUUID().slice(0, 8).toUpperCase()}`,
          title: record.email.subject.slice(0, 240) || '(No subject)',
          description: `From: ${record.email.fromAddress}\n\n${record.email.bodyText?.slice(0, 4000) || ''}`,
          status: 'todo',
          priority: 'medium',
          sourceType: 'email',
          sourceRefId: record.email.id,
          position: 0,
        })
        .returning();
      await db.update(emails).set({ linkedIssueId: issue.id, triageCategory: 'actionable_task' }).where(eq(emails.id, data.emailId));
      return { ok: true, issueId: issue.id };
    }
    const triageCategory = data.action === 'dismiss' ? 'noise' : 'reply_needed';
    await db.update(emails).set({ triageCategory }).where(eq(emails.id, data.emailId));
    return { ok: true, issueId: record.email.linkedIssueId };
  });

export const getMeetingsFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db
    .select()
    .from(meetings)
    .where(eq(meetings.workspaceId, context.workspaceId))
    .orderBy(asc(meetings.startTime));
  return rows.map(row => ({
    id: row.id,
    projectId: row.projectId,
    calendarEventId: row.calendarEventId,
    sourceEmailId: row.sourceEmailId,
    title: row.title,
    agenda: row.agenda,
    meetingUrl: row.meetingUrl,
    startTime: iso(row.startTime)!,
    endTime: iso(row.endTime)!,
    attendees: row.attendees,
    preBriefMarkdown: row.preBriefMarkdown,
    preBriefGeneratedAt: iso(row.preBriefGeneratedAt),
    transcriptText: row.transcriptText,
    summaryMarkdown: row.summaryMarkdown,
  }));
});

export const saveMeetingFn = createServerFn({ method: 'POST' })
  .validator((data: { id?: string; projectId?: string | null; title: string; agenda?: string | null; meetingUrl?: string | null; startTime: string; endTime: string; attendees?: string[]; timezone?: string | null }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const title = validateTitle(data.title);
    const startTime = new Date(data.startTime);
    const endTime = new Date(data.endTime);
    if (!Number.isFinite(startTime.getTime()) || !Number.isFinite(endTime.getTime()) || endTime <= startTime) {
      throw new Error('Meeting end time must be after its start time.');
    }
    if (data.projectId) {
      const [project] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, data.projectId), eq(projects.workspaceId, context.workspaceId))).limit(1);
      if (!project) throw new Error('Project not found.');
    }
    const result = await db.transaction(async tx => {
      const existing = data.id
        ? (await tx.select().from(meetings).where(and(eq(meetings.id, data.id), eq(meetings.workspaceId, context.workspaceId))).limit(1))[0]
        : undefined;
      let eventId = existing?.calendarEventId || randomUUID();
      const eventValues = {
        workspaceId: context.workspaceId,
        projectId: data.projectId || null,
        kind: 'meeting',
        title,
        description: data.agenda || null,
        locationOrLink: data.meetingUrl || null,
        timezone: data.timezone?.slice(0, 100) || null,
        startTime,
        endTime,
        updatedAt: new Date(),
      };
      if (existing?.calendarEventId) {
        await tx.update(calendarEvents).set(eventValues).where(and(eq(calendarEvents.id, existing.calendarEventId), eq(calendarEvents.workspaceId, context.workspaceId)));
      } else {
        await tx.insert(calendarEvents).values({ id: eventId, ...eventValues });
      }
      if (existing) {
        const [row] = await tx
          .update(meetings)
          .set({
            projectId: data.projectId || null,
            calendarEventId: eventId,
            title,
            agenda: data.agenda || null,
            meetingUrl: data.meetingUrl || null,
            startTime,
            endTime,
            attendees: data.attendees || [],
            preBriefMarkdown: null,
            preBriefGeneratedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(meetings.id, existing.id))
          .returning();
        return row;
      }
      const [row] = await tx
        .insert(meetings)
        .values({
          id: randomUUID(),
          workspaceId: context.workspaceId,
          projectId: data.projectId || null,
          calendarEventId: eventId,
          title,
          agenda: data.agenda || null,
          meetingUrl: data.meetingUrl || null,
          startTime,
          endTime,
          attendees: data.attendees || [],
        })
        .returning();
      return row;
    });
    await enqueueMeetingBrief(result.id, result.startTime);
    return {
      id: result.id,
      projectId: result.projectId,
      calendarEventId: result.calendarEventId,
      sourceEmailId: result.sourceEmailId,
      title: result.title,
      agenda: result.agenda,
      meetingUrl: result.meetingUrl,
      startTime: iso(result.startTime)!,
      endTime: iso(result.endTime)!,
      attendees: result.attendees,
      preBriefMarkdown: result.preBriefMarkdown,
      preBriefGeneratedAt: iso(result.preBriefGeneratedAt),
      transcriptText: result.transcriptText,
      summaryMarkdown: result.summaryMarkdown,
    };
  });

export const updateMeetingFn = createServerFn({ method: 'POST' })
  .validator((data: { id: string; agenda?: string | null; transcriptText?: string | null; summaryMarkdown?: string | null }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const [existing] = await db
      .select()
      .from(meetings)
      .where(and(eq(meetings.id, data.id), eq(meetings.workspaceId, context.workspaceId)))
      .limit(1);
    if (!existing) throw new Error('Meeting not found.');
    const transcriptChanged = data.transcriptText !== undefined && data.transcriptText !== existing.transcriptText;
    const [row] = await db
      .update(meetings)
      .set({
        ...(data.agenda !== undefined ? { agenda: data.agenda?.slice(0, 10000) || null } : {}),
        ...(data.transcriptText !== undefined ? { transcriptText: data.transcriptText?.slice(0, 100000) || null } : {}),
        ...(data.summaryMarkdown !== undefined ? { summaryMarkdown: data.summaryMarkdown?.slice(0, 20000) || null } : {}),
        ...(transcriptChanged ? { summaryMarkdown: null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(meetings.id, data.id), eq(meetings.workspaceId, context.workspaceId)))
      .returning();
    return {
      id: row.id,
      projectId: row.projectId,
      calendarEventId: row.calendarEventId,
      sourceEmailId: row.sourceEmailId,
      title: row.title,
      agenda: row.agenda,
      meetingUrl: row.meetingUrl,
      startTime: iso(row.startTime)!,
      endTime: iso(row.endTime)!,
      attendees: row.attendees,
      preBriefMarkdown: row.preBriefMarkdown,
      preBriefGeneratedAt: iso(row.preBriefGeneratedAt),
      transcriptText: row.transcriptText,
      summaryMarkdown: row.summaryMarkdown,
    };
  });

export const extractMeetingActionsFn = createServerFn({ method: 'POST' })
  .validator((data: { meetingId: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const [meeting] = await db
      .select({ id: meetings.id, transcriptText: meetings.transcriptText })
      .from(meetings)
      .where(and(eq(meetings.id, data.meetingId), eq(meetings.workspaceId, context.workspaceId)))
      .limit(1);
    if (!meeting) throw new Error('Meeting not found.');
    if (!meeting.transcriptText?.trim()) throw new Error('Add a transcript before extracting action items.');
    await enqueueTranscriptExtraction(meeting.id);
    return { ok: true };
  });

export const getCalendarEventsFn = createServerFn({ method: 'GET' })
  .validator((data: { projectId?: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const filter = data.projectId
      ? and(eq(calendarEvents.workspaceId, context.workspaceId), eq(calendarEvents.projectId, data.projectId))
      : eq(calendarEvents.workspaceId, context.workspaceId);
    const rows = await db.select().from(calendarEvents).where(filter).orderBy(asc(calendarEvents.startTime));
    const dueIssues = await db
      .select()
      .from(issues)
      .where(
        and(
          eq(issues.workspaceId, context.workspaceId),
          ne(issues.status, 'done'),
          ...(data.projectId ? [eq(issues.projectId, data.projectId)] : []),
        ),
      );
    return [
      ...rows.map(safeEvent),
      ...dueIssues
        .filter(issue => issue.dueDate)
        .map(issue => {
          const due = new Date(issue.dueDate!);
          return {
            id: `deadline-${issue.id}`,
            projectId: issue.projectId,
            kind: 'deadline',
            title: issue.title,
            description: `Due ${issue.identifier}`,
            locationOrLink: null,
            timezone: null,
            startTime: due.toISOString(),
            endTime: new Date(due.getTime() + 30 * 60 * 1000).toISOString(),
          };
        }),
    ].sort((a, b) => a.startTime.localeCompare(b.startTime));
  });

export const importCalendarIcsFn = createServerFn({ method: 'POST' })
  .validator((data: { source: string; projectId?: string | null }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    if (!data.source.trim() || data.source.length > 2_000_000) throw new Error('ICS content must be between 1 byte and 2 MB.');
    if (data.projectId) {
      const [project] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, data.projectId), eq(projects.workspaceId, context.workspaceId))).limit(1);
      if (!project) throw new Error('Project not found.');
    }
    const parsed = parseCalendarEvents(data.source);
    let imported = 0;
    for (const item of parsed) {
      if (!Number.isFinite(new Date(item.startTime).getTime()) || !Number.isFinite(new Date(item.endTime).getTime())) continue;
      const startTime = new Date(item.startTime);
      const endTime = new Date(item.endTime);
      if (endTime <= startTime) continue;
      const [row] = await db
        .insert(calendarEvents)
        .values({
          id: randomUUID(),
          workspaceId: context.workspaceId,
          projectId: data.projectId || null,
          kind: item.kind,
          title: validateTitle(item.title || 'Imported event'),
          description: item.description?.slice(0, 10000) || null,
          locationOrLink: item.locationOrLink?.slice(0, 1000) || null,
          timezone: item.timezone,
          startTime,
          endTime,
          icsUid: item.uid || null,
        })
        .onConflictDoNothing()
        .returning({ id: calendarEvents.id });
      if (row) imported++;
    }
    return { imported, skipped: Math.max(0, parsed.length - imported) };
  });

export const exportCalendarIcsFn = createServerFn({ method: 'GET' })
  .validator((data: { projectId?: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const filter = data.projectId
      ? and(eq(calendarEvents.workspaceId, context.workspaceId), eq(calendarEvents.projectId, data.projectId))
      : eq(calendarEvents.workspaceId, context.workspaceId);
    const rows = await db.select().from(calendarEvents).where(filter).orderBy(asc(calendarEvents.startTime));
    const blocks = rows
      .map(event =>
        formatIcsCalendarEvent({
          uid: event.icsUid || event.id,
          title: event.title,
          description: event.description || '',
          locationOrLink: event.locationOrLink || '',
          timezone: event.timezone || 'UTC',
          startTime: event.startTime,
          endTime: event.endTime,
          kind: 'meeting',
          attendees: [],
        }),
      )
      .map(document => document.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/)?.[0])
      .filter((block): block is string => Boolean(block));
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZYT//Autopilot Calendar//EN', ...blocks, 'END:VCALENDAR', ''].join('\r\n');
  });

export const getMailboxesFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db.select().from(mailboxes).where(eq(mailboxes.workspaceId, context.workspaceId)).orderBy(asc(mailboxes.label));
  return rows.map(row => ({
    id: row.id,
    label: row.label,
    emailAddress: row.emailAddress,
    isActive: row.isActive,
    autoCreateIssue: row.autoCreateIssue,
    autoSyncSchedule: row.autoSyncSchedule,
    autoDraftReply: row.autoDraftReply,
    lastSyncedAt: iso(row.lastSyncedAt),
  }));
});

export const saveMailboxFn = createServerFn({ method: 'POST' })
  .validator((data: { id?: string; projectId?: string | null; label: string; emailAddress: string; imapHost: string; imapPort: number; imapSecure: boolean; smtpHost: string; smtpPort: number; smtpSecure: boolean; username: string; password?: string; autoCreateIssue?: boolean; autoSyncSchedule?: boolean; autoDraftReply?: boolean }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    requireAdmin(context);
    const label = validateTitle(data.label);
    const emailAddress = data.emailAddress.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress)) throw new Error('Enter a valid mailbox email address.');
    const existing = data.id
      ? (await db.select().from(mailboxes).where(and(eq(mailboxes.id, data.id), eq(mailboxes.workspaceId, context.workspaceId))).limit(1))[0]
      : undefined;
    if (data.id && !existing) throw new Error('Mailbox not found.');
    if (!existing && !data.password) throw new Error('Mailbox password is required.');
    const password = data.password || '';
    if (password) {
      await testMailboxConnection({
        imapHost: data.imapHost,
        imapPort: data.imapPort,
        imapSecure: data.imapSecure,
        smtpHost: data.smtpHost,
        smtpPort: data.smtpPort,
        smtpSecure: data.smtpSecure,
        username: data.username,
        password,
      });
    }
    const values = {
      workspaceId: context.workspaceId,
      projectId: data.projectId || null,
      label,
      emailAddress,
      imapHost: data.imapHost.trim(),
      imapPort: data.imapPort,
      imapSecure: data.imapSecure,
      smtpHost: data.smtpHost.trim(),
      smtpPort: data.smtpPort,
      smtpSecure: data.smtpSecure,
      username: data.username.trim(),
      autoCreateIssue: data.autoCreateIssue ?? true,
      autoSyncSchedule: data.autoSyncSchedule ?? true,
      autoDraftReply: data.autoDraftReply ?? false,
      isActive: true,
      updatedAt: new Date(),
    };
    const [row] = existing
      ? await db
          .update(mailboxes)
          .set({ ...values, encryptedPassword: password ? encryptSecret(password) : existing.encryptedPassword })
          .where(and(eq(mailboxes.id, existing.id), eq(mailboxes.workspaceId, context.workspaceId)))
          .returning()
      : await db
          .insert(mailboxes)
          .values({ id: randomUUID(), ...values, encryptedPassword: encryptSecret(password) })
          .returning();
    return { id: row.id, label: row.label, emailAddress: row.emailAddress };
  });

export const syncMailboxFn = createServerFn({ method: 'POST' })
  .validator((data: { mailboxId: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const [mailbox] = await db
      .select({ id: mailboxes.id })
      .from(mailboxes)
      .where(and(eq(mailboxes.id, data.mailboxId), eq(mailboxes.workspaceId, context.workspaceId), eq(mailboxes.isActive, true)))
      .limit(1);
    if (!mailbox) throw new Error('Mailbox not found or inactive.');
    await enqueueMailboxSync(mailbox.id);
    return { ok: true };
  });

export const sendDraftFn = createServerFn({ method: 'POST' })
  .validator((data: { emailId: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const [row] = await db
      .select({ email: emails, mailbox: mailboxes })
      .from(emails)
      .innerJoin(mailboxes, and(eq(mailboxes.id, emails.mailboxId), eq(mailboxes.workspaceId, context.workspaceId)))
      .where(eq(emails.id, data.emailId))
      .limit(1);
    if (!row?.email.draftReply) throw new Error('No reply draft is available.');
    await sendMailboxMessage(row.mailbox.id, {
      to: [row.email.fromAddress],
      subject: `Re: ${row.email.subject}`,
      text: row.email.draftReply,
    });
    await db.update(emails).set({ triageCategory: 'reply_sent' }).where(eq(emails.id, data.emailId));
    return { ok: true };
  });

export const getMembersFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db
    .select({ membership: workspaceMembers, user })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, context.workspaceId))
    .orderBy(asc(user.name));
  return rows.map(({ membership, user }) => ({
    id: membership.id,
    userId: user.id,
    name: user.name,
    email: user.email,
    role: membership.role,
    teamId: membership.teamId,
  }));
});

export const updateMemberRoleFn = createServerFn({ method: 'POST' })
  .validator((data: { userId: string; role: 'admin' | 'member' | 'guest' }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    requireAdmin(context);
    if (data.userId === context.userId && context.role === 'owner') throw new Error('The workspace owner role cannot be changed here.');
    const [member] = await db
      .update(workspaceMembers)
      .set({ role: data.role })
      .where(and(eq(workspaceMembers.workspaceId, context.workspaceId), eq(workspaceMembers.userId, data.userId), ne(workspaceMembers.role, 'owner')))
      .returning({ id: workspaceMembers.id });
    if (!member) throw new Error('Member not found or cannot be changed.');
    return { ok: true };
  });

export const removeMemberFn = createServerFn({ method: 'POST' })
  .validator((data: { userId: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    requireAdmin(context);
    if (data.userId === context.userId) throw new Error('You cannot remove yourself from this workspace.');
    const [member] = await db
      .delete(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, context.workspaceId), eq(workspaceMembers.userId, data.userId), ne(workspaceMembers.role, 'owner')))
      .returning({ id: workspaceMembers.id });
    if (!member) throw new Error('Member not found or cannot be removed.');
    return { ok: true };
  });

export const getTeamsFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db.select().from(teams).where(eq(teams.workspaceId, context.workspaceId)).orderBy(asc(teams.name));
  return rows.map(row => ({ id: row.id, name: row.name, key: row.key, description: row.description }));
});

export const createTeamFn = createServerFn({ method: 'POST' })
  .validator((data: { name: string; key: string; description?: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    requireAdmin(context);
    const key = data.key.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{1,7}$/.test(key)) throw new Error('Team key must be 2 to 8 letters or numbers.');
    const [row] = await db
      .insert(teams)
      .values({ id: randomUUID(), workspaceId: context.workspaceId, name: validateTitle(data.name), key, description: data.description?.slice(0, 2000) || null })
      .returning();
    return { id: row.id, name: row.name, key: row.key, description: row.description };
  });

export const createProjectFn = createServerFn({ method: 'POST' })
  .validator((data: { name: string; key: string; teamId?: string | null; description?: string; defaultView?: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    requireAdmin(context);
    const key = data.key.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{1,7}$/.test(key)) throw new Error('Project key must be 2 to 8 letters or numbers.');
    if (data.teamId) {
      const [team] = await db.select({ id: teams.id }).from(teams).where(and(eq(teams.id, data.teamId), eq(teams.workspaceId, context.workspaceId))).limit(1);
      if (!team) throw new Error('Team not found.');
    }
    const [row] = await db
      .insert(projects)
      .values({
        id: randomUUID(),
        workspaceId: context.workspaceId,
        teamId: data.teamId || null,
        key,
        name: validateTitle(data.name),
        description: data.description?.slice(0, 4000) || null,
        status: 'active',
        defaultView: data.defaultView || 'board',
      })
      .returning();
    return safeProject(row);
  });

export const getActivityFn = createServerFn({ method: 'GET' }).handler(async () => {
  const context = await requireContext();
  const rows = await db.select().from(agentRuns).where(eq(agentRuns.workspaceId, context.workspaceId)).orderBy(desc(agentRuns.startedAt)).limit(100);
  return rows.map(row => ({
    id: row.id,
    runKind: row.runKind,
    status: row.status,
    summary: row.summary,
    startedAt: iso(row.startedAt)!,
    finishedAt: iso(row.finishedAt),
  }));
});

export const getIssueCommentsFn = createServerFn({ method: 'GET' })
  .validator((data: { issueId: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const [issue] = await db.select({ id: issues.id }).from(issues).where(and(eq(issues.id, data.issueId), eq(issues.workspaceId, context.workspaceId))).limit(1);
    if (!issue) throw new Error('Issue not found.');
    const rows = await db
      .select({ comment: issueComments, user })
      .from(issueComments)
      .innerJoin(user, eq(user.id, issueComments.authorId))
      .where(and(eq(issueComments.workspaceId, context.workspaceId), eq(issueComments.issueId, data.issueId)))
      .orderBy(asc(issueComments.createdAt));
    return rows.map(({ comment, user }) => ({
      id: comment.id,
      issueId: comment.issueId,
      userId: user.id,
      authorName: user.name,
      body: comment.body,
      createdAt: iso(comment.createdAt)!,
    }));
  });

export const createIssueCommentFn = createServerFn({ method: 'POST' })
  .validator((data: { issueId: string; body: string }) => data)
  .handler(async ({ data }) => {
    const context = await requireContext();
    const body = data.body.trim();
    if (!body || body.length > 5000) throw new Error('Comment must have 1 to 5,000 characters.');
    const [issue] = await db.select({ id: issues.id }).from(issues).where(and(eq(issues.id, data.issueId), eq(issues.workspaceId, context.workspaceId))).limit(1);
    if (!issue) throw new Error('Issue not found.');
    const [comment] = await db
      .insert(issueComments)
      .values({ id: randomUUID(), workspaceId: context.workspaceId, issueId: data.issueId, authorId: context.userId, body })
      .returning();
    return { id: comment.id, issueId: comment.issueId, userId: context.userId, authorName: context.userName, body: comment.body, createdAt: iso(comment.createdAt)! };
  });

export const getAuthSessionFn = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() });
  if (!session?.user) return null;
  return { user: { id: session.user.id, name: session.user.name, email: session.user.email } };
});
