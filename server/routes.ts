import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import ICAL from 'ical.js';
import { auth } from '../src/lib/auth.js';
import { encryptCredential } from '../src/lib/crypto.js';
import { db, databaseConfigured, pool } from '../src/db/index.js';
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
  workspaceMembers,
  workspaces,
} from '../src/db/schema.js';
import { enqueueJob } from '../src/workers/scheduler.js';

type AuthSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
type ApiEnv = { Variables: { session: AuthSession; workspaceId: string; memberId: string } };

const issueStatus = z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done']);
const issuePriority = z.enum(['urgent', 'high', 'medium', 'low']);
const createIssueBody = z.object({
  title: z.string().trim().min(3).max(240),
  description: z.string().max(20_000).optional().default(''),
  projectId: z.string().nullable().optional(),
  status: issueStatus.optional().default('todo'),
  priority: issuePriority.optional().default('medium'),
  assigneeId: z.string().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  labels: z.array(z.string().max(60)).max(20).optional().default([]),
});
const patchIssueBody = createIssueBody.partial();
const createMailboxBody = z.object({
  label: z.string().trim().min(1).max(80),
  emailAddress: z.email().max(255),
  imapHost: z.string().trim().min(1).max(255),
  imapPort: z.number().int().min(1).max(65535),
  smtpHost: z.string().trim().min(1).max(255),
  smtpPort: z.number().int().min(1).max(65535),
  username: z.string().trim().min(1).max(255),
  password: z.string().min(8).max(2048),
  projectId: z.string().nullable().optional(),
  autoCreateIssue: z.boolean().optional().default(false),
  autoDraftReply: z.boolean().optional().default(true),
});
const createProjectBody = z.object({
  name: z.string().trim().min(2).max(120),
  key: z
    .string()
    .trim()
    .min(2)
    .max(12)
    .regex(/^[a-zA-Z0-9]+$/),
  description: z.string().max(4000).optional().default(''),
  teamId: z.string().nullable().optional(),
});
const createTeamBody = z.object({
  name: z.string().trim().min(2).max(120),
  key: z
    .string()
    .trim()
    .min(2)
    .max(12)
    .regex(/^[a-zA-Z0-9]+$/),
  description: z.string().max(2000).optional().default(''),
});
const createMemberBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(255),
  title: z.string().max(120).optional(),
  teamId: z.string().nullable().optional(),
});
const meetingUpdateBody = z.object({
  agenda: z.string().max(20_000).nullable().optional(),
  transcriptText: z.string().max(100_000).nullable().optional(),
});
const issueCommentBody = z.object({ bodyText: z.string().trim().min(1).max(10_000) });

function randomId() {
  return crypto.randomUUID();
}

async function memberFor(user: AuthSession['user']) {
  const [byUser] = await db.select().from(workspaceMembers).where(eq(workspaceMembers.userId, user.id)).limit(1);
  if (byUser) return byUser;
  const [byEmail] = await db.select().from(workspaceMembers).where(eq(workspaceMembers.email, user.email.toLowerCase())).limit(1);
  if (byEmail && !byEmail.userId) {
    await db.update(workspaceMembers).set({ userId: user.id }).where(eq(workspaceMembers.id, byEmail.id));
    return { ...byEmail, userId: user.id };
  }

  const workspaceId = randomId();
  const memberId = randomId();
  const shortName = user.name.trim().split(/\s+/)[0] || 'My';
  const slug = `workspace-${randomId().slice(0, 8)}`;
  await db.transaction(async tx => {
    await tx.insert(workspaces).values({ id: workspaceId, name: `${shortName}'s workspace`, slug });
    await tx.insert(workspaceMembers).values({
      id: memberId,
      workspaceId,
      userId: user.id,
      name: user.name,
      email: user.email.toLowerCase(),
      role: 'owner',
    });
  });
  const [created] = await db.select().from(workspaceMembers).where(eq(workspaceMembers.id, memberId)).limit(1);
  return created;
}

const requireSession = createMiddleware<ApiEnv>(async (c, next) => {
  if (!databaseConfigured()) return c.json({ error: 'Set DATABASE_URL to enable workspace sync.' }, 503);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: 'Sign in to sync workspace data.' }, 401);
  const member = await memberFor(session.user);
  c.set('session', session);
  c.set('workspaceId', member.workspaceId);
  c.set('memberId', member.id);
  await next();
});

export const api = new Hono();
api.get('/health', async c => {
  if (!databaseConfigured()) return c.json({ ok: true, database: 'unconfigured' });
  try {
    await pool.query('select 1');
    return c.json({ ok: true, database: 'ready' });
  } catch {
    return c.json({ ok: false, database: 'unavailable' }, 503);
  }
});
api.all('/auth/*', c => auth.handler(c.req.raw));

const secure = new Hono<ApiEnv>();
secure.use('*', requireSession);

secure.get('/bootstrap', async c => {
  const workspaceId = c.get('workspaceId');
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  if (!workspace) return c.json({ error: 'Workspace not found.' }, 404);
  const [teamRows, memberRows, projectRows, issueRows, commentRows, eventRows, meetingRows, mailboxRows, emailRows, runRows] = await Promise.all([
    db.select().from(teams).where(eq(teams.workspaceId, workspaceId)),
    db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId)),
    db.select().from(projects).where(eq(projects.workspaceId, workspaceId)),
    db.select().from(issues).where(eq(issues.workspaceId, workspaceId)).orderBy(desc(issues.createdAt)),
    db.select().from(issueComments).where(eq(issueComments.workspaceId, workspaceId)).orderBy(desc(issueComments.createdAt)).limit(200),
    db.select().from(calendarEvents).where(eq(calendarEvents.workspaceId, workspaceId)).orderBy(calendarEvents.startsAt),
    db.select().from(meetings).where(eq(meetings.workspaceId, workspaceId)).orderBy(meetings.startsAt),
    db
      .select({
        id: mailboxes.id,
        label: mailboxes.label,
        emailAddress: mailboxes.emailAddress,
        projectId: mailboxes.projectId,
        enabled: mailboxes.enabled,
        lastSyncedAt: mailboxes.lastSyncedAt,
      })
      .from(mailboxes)
      .where(eq(mailboxes.workspaceId, workspaceId)),
    db
      .select({
        id: emails.id,
        subject: emails.subject,
        fromAddress: emails.fromAddress,
        bodyText: emails.bodyText,
        receivedAt: emails.receivedAt,
        triageCategory: emails.triageCategory,
        draftReply: emails.draftReply,
        linkedIssueId: emails.linkedIssueId,
        linkedMeetingId: emails.linkedMeetingId,
        readAt: emails.readAt,
      })
      .from(emails)
      .where(eq(emails.workspaceId, workspaceId))
      .orderBy(desc(emails.receivedAt)),
    db.select().from(agentRuns).where(eq(agentRuns.workspaceId, workspaceId)).orderBy(desc(agentRuns.createdAt)).limit(50),
  ]);
  return c.json({
    workspace,
    currentMemberId: c.get('memberId'),
    teams: teamRows,
    members: memberRows,
    projects: projectRows,
    issues: issueRows,
    issueComments: commentRows,
    calendarEvents: eventRows,
    meetings: meetingRows,
    mailboxes: mailboxRows,
    emails: emailRows,
    agentRuns: runRows,
  });
});

secure.post('/issues', async c => {
  const parsed = createIssueBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Issue details are invalid.' }, 400);
  const body = parsed.data;
  const workspaceId = c.get('workspaceId');
  if (body.assigneeId) {
    const [member] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.id, body.assigneeId), eq(workspaceMembers.workspaceId, workspaceId)))
      .limit(1);
    if (!member) return c.json({ error: 'Choose a member in this workspace.' }, 400);
  }
  if (body.projectId) {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, body.projectId), eq(projects.workspaceId, workspaceId)))
      .limit(1);
    if (!project) return c.json({ error: 'Choose a project in this workspace.' }, 400);
  }
  const id = randomId();
  const [created] = await db
    .insert(issues)
    .values({
      id,
      workspaceId,
      projectId: body.projectId ?? null,
      identifier: `ZYT-${randomId().slice(0, 8).toUpperCase()}`,
      title: body.title,
      description: body.description,
      status: body.status,
      priority: body.priority,
      assigneeId: body.assigneeId ?? c.get('memberId'),
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      labels: body.labels,
      createdBy: c.get('session').user.id,
    })
    .returning();
  return c.json(created, 201);
});

secure.patch('/issues/:issueId', async c => {
  const parsed = patchIssueBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Issue changes are invalid.' }, 400);
  const workspaceId = c.get('workspaceId');
  const issueId = c.req.param('issueId');
  const [current] = await db
    .select()
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .limit(1);
  if (!current) return c.json({ error: 'Issue not found.' }, 404);
  const body = parsed.data;
  if (body.projectId) {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, body.projectId), eq(projects.workspaceId, workspaceId)))
      .limit(1);
    if (!project) return c.json({ error: 'Choose a project in this workspace.' }, 400);
  }
  if (body.assigneeId) {
    const [member] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.id, body.assigneeId), eq(workspaceMembers.workspaceId, workspaceId)))
      .limit(1);
    if (!member) return c.json({ error: 'Choose a member in this workspace.' }, 400);
  }
  const values: Partial<typeof issues.$inferInsert> = { updatedAt: new Date() };
  if (body.title !== undefined) values.title = body.title;
  if (body.description !== undefined) values.description = body.description;
  if (body.projectId !== undefined) values.projectId = body.projectId;
  if (body.status !== undefined) values.status = body.status;
  if (body.priority !== undefined) values.priority = body.priority;
  if (body.assigneeId !== undefined) values.assigneeId = body.assigneeId;
  if (body.dueDate !== undefined) values.dueDate = body.dueDate ? new Date(body.dueDate) : null;
  if (body.labels !== undefined) values.labels = body.labels;
  const [updated] = await db.update(issues).set(values).where(eq(issues.id, issueId)).returning();
  return c.json(updated);
});

secure.post('/issues/:issueId/comments', async c => {
  const parsed = issueCommentBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Comment cannot be empty.' }, 400);
  const issueId = c.req.param('issueId');
  const workspaceId = c.get('workspaceId');
  const [issue] = await db
    .select({ id: issues.id })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .limit(1);
  if (!issue) return c.json({ error: 'Issue not found.' }, 404);
  const [created] = await db
    .insert(issueComments)
    .values({ id: randomId(), workspaceId, issueId, authorMemberId: c.get('memberId'), bodyText: parsed.data.bodyText })
    .returning();
  return c.json(created, 201);
});

secure.post('/projects', async c => {
  const parsed = createProjectBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Project details are invalid.' }, 400);
  const body = parsed.data;
  const workspaceId = c.get('workspaceId');
  if (body.teamId) {
    const [team] = await db
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.id, body.teamId), eq(teams.workspaceId, workspaceId)))
      .limit(1);
    if (!team) return c.json({ error: 'Choose a team in this workspace.' }, 400);
  }
  const [created] = await db
    .insert(projects)
    .values({
      id: randomId(),
      workspaceId,
      teamId: body.teamId ?? null,
      leadMemberId: c.get('memberId'),
      name: body.name,
      key: body.key.toUpperCase(),
      description: body.description,
      status: 'active',
      defaultView: 'board',
    })
    .returning();
  return c.json(created, 201);
});

secure.post('/teams', async c => {
  const parsed = createTeamBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Team details are invalid.' }, 400);
  const [created] = await db
    .insert(teams)
    .values({
      id: randomId(),
      workspaceId: c.get('workspaceId'),
      name: parsed.data.name,
      key: parsed.data.key.toUpperCase(),
      description: parsed.data.description,
    })
    .returning();
  return c.json(created, 201);
});

secure.post('/members', async c => {
  const parsed = createMemberBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Member details are invalid.' }, 400);
  const body = parsed.data;
  const workspaceId = c.get('workspaceId');
  if (body.teamId) {
    const [team] = await db
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.id, body.teamId), eq(teams.workspaceId, workspaceId)))
      .limit(1);
    if (!team) return c.json({ error: 'Choose a team in this workspace.' }, 400);
  }
  const [created] = await db
    .insert(workspaceMembers)
    .values({
      id: randomId(),
      workspaceId,
      name: body.name,
      email: body.email.toLowerCase(),
      title: body.title ?? null,
      teamId: body.teamId ?? null,
      role: 'member',
    })
    .returning();
  return c.json(created, 201);
});

secure.patch('/meetings/:meetingId', async c => {
  const parsed = meetingUpdateBody.safeParse(await c.req.json());
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    return c.json({ error: 'Add an agenda or transcript to save.' }, 400);
  }
  const meetingId = c.req.param('meetingId');
  const [updated] = await db
    .update(meetings)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, c.get('workspaceId'))))
    .returning();
  return updated ? c.json(updated) : c.json({ error: 'Meeting not found.' }, 404);
});

secure.post('/mailboxes/:mailboxId/sync', async c => {
  const mailboxId = c.req.param('mailboxId');
  const workspaceId = c.get('workspaceId');
  const [mailbox] = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(and(eq(mailboxes.id, mailboxId), eq(mailboxes.workspaceId, workspaceId)))
    .limit(1);
  if (!mailbox) return c.json({ error: 'Mailbox not found.' }, 404);
  const jobId = await enqueueJob('zyt.mail.sync-one', { mailboxId, workspaceId });
  return c.json({ queued: Boolean(jobId) }, 202);
});

secure.post('/mailboxes', async c => {
  const parsed = createMailboxBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Mailbox details are invalid.' }, 400);
  const body = parsed.data;
  const workspaceId = c.get('workspaceId');
  if (body.projectId) {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, body.projectId), eq(projects.workspaceId, workspaceId)))
      .limit(1);
    if (!project) return c.json({ error: 'Choose a project in this workspace.' }, 400);
  }
  const [created] = await db
    .insert(mailboxes)
    .values({
      id: randomId(),
      workspaceId,
      projectId: body.projectId ?? null,
      label: body.label,
      emailAddress: body.emailAddress.toLowerCase(),
      imapHost: body.imapHost,
      imapPort: body.imapPort,
      smtpHost: body.smtpHost,
      smtpPort: body.smtpPort,
      username: body.username,
      encryptedPassword: encryptCredential(body.password),
      autoCreateIssue: body.autoCreateIssue,
      autoDraftReply: body.autoDraftReply,
    })
    .returning({ id: mailboxes.id, label: mailboxes.label, emailAddress: mailboxes.emailAddress, enabled: mailboxes.enabled });
  return c.json(created, 201);
});

secure.post('/emails/:emailId/send-draft', async c => {
  const workspaceId = c.get('workspaceId');
  const emailId = c.req.param('emailId');
  const [email] = await db
    .select({ id: emails.id, draftReply: emails.draftReply })
    .from(emails)
    .where(and(eq(emails.id, emailId), eq(emails.workspaceId, workspaceId)))
    .limit(1);
  if (!email) return c.json({ error: 'Email not found.' }, 404);
  if (!email.draftReply) return c.json({ error: 'This email has no draft reply.' }, 409);
  const jobId = await enqueueJob('zyt.mail.send-draft', { emailId, workspaceId });
  return c.json({ queued: Boolean(jobId) }, 202);
});

secure.post('/emails/:emailId/dismiss-draft', async c => {
  const emailId = c.req.param('emailId');
  const [email] = await db
    .select({ id: emails.id, draftReply: emails.draftReply })
    .from(emails)
    .where(and(eq(emails.id, emailId), eq(emails.workspaceId, c.get('workspaceId'))))
    .limit(1);
  if (!email) return c.json({ error: 'Email not found.' }, 404);
  if (!email.draftReply) return c.json({ error: 'This email no longer has a reply draft.' }, 409);
  await db.update(emails).set({ draftReply: null }).where(eq(emails.id, emailId));
  return c.json({ dismissed: true });
});

secure.post('/meetings/:meetingId/brief', async c => {
  const meetingId = c.req.param('meetingId');
  const workspaceId = c.get('workspaceId');
  const [meeting] = await db
    .select({ id: meetings.id })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
    .limit(1);
  if (!meeting) return c.json({ error: 'Meeting not found.' }, 404);
  const jobId = await enqueueJob('zyt.meeting.brief-one', { meetingId, workspaceId });
  return c.json({ queued: Boolean(jobId) }, 202);
});

secure.post('/meetings/:meetingId/extract-actions', async c => {
  const meetingId = c.req.param('meetingId');
  const workspaceId = c.get('workspaceId');
  const [meeting] = await db
    .select({ id: meetings.id, transcriptText: meetings.transcriptText })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
    .limit(1);
  if (!meeting) return c.json({ error: 'Meeting not found.' }, 404);
  if (!meeting.transcriptText) return c.json({ error: 'Add a transcript before extracting action items.' }, 409);
  if (!process.env.LLM_API_KEY) return c.json({ error: 'Set LLM_API_KEY before extracting meeting actions.' }, 503);
  const jobId = await enqueueJob('zyt.meeting.extract-actions', { meetingId, workspaceId });
  return c.json({ queued: Boolean(jobId) }, 202);
});

function icsEscape(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function icsDate(value: Date) {
  return value
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

secure.get('/calendar/export.ics', async c => {
  const workspaceId = c.get('workspaceId');
  const eventRows = await db.select().from(calendarEvents).where(eq(calendarEvents.workspaceId, workspaceId)).orderBy(calendarEvents.startsAt);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZYT Workspace//Calendar//EN', 'CALSCALE:GREGORIAN'];
  for (const event of eventRows) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${icsEscape(event.icsUid || `${event.id}@zyt`)}`,
      `DTSTAMP:${icsDate(event.createdAt)}`,
      `DTSTART:${icsDate(event.startsAt)}`,
      `DTEND:${icsDate(event.endsAt)}`,
      `SUMMARY:${icsEscape(event.title)}`,
    );
    if (event.description) lines.push(`DESCRIPTION:${icsEscape(event.description)}`);
    if (event.location) lines.push(`LOCATION:${icsEscape(event.location)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return c.body(`${lines.join('\r\n')}\r\n`, 200, {
    'content-type': 'text/calendar; charset=utf-8',
    'content-disposition': 'attachment; filename=zyt-calendar.ics',
  });
});

secure.post('/calendar/import', async c => {
  const raw = await c.req.text();
  if (raw.length > 1_000_000) return c.json({ error: 'Calendar file is larger than 1 MB.' }, 413);
  let calendar: ICAL.Component;
  try {
    calendar = new ICAL.Component(ICAL.parse(raw));
  } catch {
    return c.json({ error: 'This is not a valid calendar file.' }, 400);
  }
  const workspaceId = c.get('workspaceId');
  const imported: { title: string; startsAt: string }[] = [];
  for (const component of calendar.getAllSubcomponents('vevent').slice(0, 500)) {
    try {
      const event = new ICAL.Event(component);
      if (!event.startDate) continue;
      const startsAt = event.startDate.toJSDate();
      const endsAt = event.endDate?.toJSDate() ?? new Date(startsAt.getTime() + 60 * 60 * 1000);
      const id = randomId();
      await db
        .insert(calendarEvents)
        .values({
          id,
          workspaceId,
          title: event.summary || 'Imported calendar event',
          description: event.description || null,
          location: event.location || null,
          startsAt,
          endsAt,
          sourceType: 'ics_import',
          icsUid: event.uid || null,
        })
        .onConflictDoNothing();
      const [storedEvent] = await db
        .select({ id: calendarEvents.id })
        .from(calendarEvents)
        .where(and(eq(calendarEvents.workspaceId, workspaceId), event.uid ? eq(calendarEvents.icsUid, event.uid) : eq(calendarEvents.id, id)))
        .limit(1);
      if (!storedEvent) continue;
      const [existingMeeting] = await db
        .select({ id: meetings.id })
        .from(meetings)
        .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.calendarEventId, storedEvent.id)))
        .limit(1);
      if (!existingMeeting) {
        await db
          .insert(meetings)
          .values({
            id: randomId(),
            workspaceId,
            projectId: null,
            calendarEventId: storedEvent.id,
            title: event.summary || 'Imported calendar event',
            agenda: event.description || null,
            startsAt,
            endsAt,
          })
          .onConflictDoNothing();
      }
      imported.push({ title: event.summary || 'Imported calendar event', startsAt: startsAt.toISOString() });
    } catch {
      // Skip malformed VEVENT entries while keeping valid events from the same file.
    }
  }
  return c.json({ imported: imported.length, events: imported }, 201);
});

secure.onError((error, c) => {
  console.error('[api] request failed', error);
  return c.json({ error: 'The request could not be completed.' }, 500);
});

api.route('/', secure);
