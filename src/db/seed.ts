import 'dotenv/config';
import { and, eq } from 'drizzle-orm';
import { encryptMailboxCredential } from '../server/credentials.server';
import { closeDb, getDb } from '../server/db.server';
import { getAuth } from '../server/auth.server';
import {
  activities,
  calendarEvents,
  emails,
  issueComments,
  issues,
  mailboxes,
  meetings,
  projectMembers,
  projects,
  savedViews,
  teamMembers,
  teams,
  user,
  userPreferences,
  workspaceMembers,
  workspaces,
} from './schema';

const ids = {
  workspace: '10000000-0000-4000-8000-000000000001',
  users: {
    sarah: '11000000-0000-4000-8000-000000000002',
    john: '11000000-0000-4000-8000-000000000003',
    emma: '11000000-0000-4000-8000-000000000004',
    priya: '11000000-0000-4000-8000-000000000005',
    marcus: '11000000-0000-4000-8000-000000000006',
  },
  teams: {
    product: '20000000-0000-4000-8000-000000000001',
    design: '20000000-0000-4000-8000-000000000002',
    engineering: '20000000-0000-4000-8000-000000000003',
    marketing: '20000000-0000-4000-8000-000000000004',
  },
  projects: {
    web: '30000000-0000-4000-8000-000000000001',
    mobile: '30000000-0000-4000-8000-000000000002',
    marketing: '30000000-0000-4000-8000-000000000003',
  },
  issues: {
    navigation: '40000000-0000-4000-8000-000000000001',
    wireframes: '40000000-0000-4000-8000-000000000002',
    onboarding: '40000000-0000-4000-8000-000000000003',
    push: '40000000-0000-4000-8000-000000000004',
    campaign: '40000000-0000-4000-8000-000000000005',
    emailCopy: '40000000-0000-4000-8000-000000000006',
  },
  events: {
    designReview: '50000000-0000-4000-8000-000000000001',
    sprintPlanning: '50000000-0000-4000-8000-000000000002',
  },
  meeting: '51000000-0000-4000-8000-000000000001',
  mailbox: '52000000-0000-4000-8000-000000000001',
  email: '53000000-0000-4000-8000-000000000001',
};

const daysFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1_000);

async function ensureSeedOwner() {
  const db = getDb();
  const email = (process.env.SEED_OWNER_EMAIL ?? 'owner@gr8rstudio.local').trim().toLowerCase();
  let [owner] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (owner) return owner;

  const password = process.env.SEED_OWNER_PASSWORD;
  if (!password || password.length < 12) {
    throw new Error('Set SEED_OWNER_PASSWORD to a development-only password of at least 12 characters.');
  }
  await getAuth().api.signUpEmail({
    body: { name: 'Tanjim Islam', email, password },
  });
  [owner] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (!owner) throw new Error('Better Auth did not create the seed owner.');
  return owner;
}

async function seed() {
  const db = getDb();
  const owner = await ensureSeedOwner();
  const members = [
    { userId: owner.id, name: owner.name, email: owner.email, role: 'owner' as const },
    {
      userId: ids.users.sarah,
      name: 'Sarah Chen',
      email: 'sarah@gr8rstudio.local',
      role: 'admin' as const,
    },
    {
      userId: ids.users.john,
      name: 'John Carter',
      email: 'john@gr8rstudio.local',
      role: 'member' as const,
    },
    {
      userId: ids.users.emma,
      name: 'Emma Wilson',
      email: 'emma@gr8rstudio.local',
      role: 'member' as const,
    },
    {
      userId: ids.users.priya,
      name: 'Priya Patel',
      email: 'priya@gr8rstudio.local',
      role: 'member' as const,
    },
    {
      userId: ids.users.marcus,
      name: 'Marcus Lee',
      email: 'marcus@gr8rstudio.local',
      role: 'member' as const,
    },
  ];
  const mailboxAddress = 'operations@gr8rstudio.local';
  const encrypted = encryptMailboxCredential('development-only-placeholder-credential', ids.workspace, mailboxAddress);

  await db.transaction(async tx => {
    await tx
      .insert(workspaces)
      .values({
        id: ids.workspace,
        name: 'Gr8r Studio',
        slug: 'gr8r-studio',
        key: 'GR8R',
        plan: 'team',
        brandColor: '#1D1C1A',
        nextIssueNumber: 110,
      })
      .onConflictDoUpdate({
        target: workspaces.id,
        set: { name: 'Gr8r Studio', plan: 'team', brandColor: '#1D1C1A', updatedAt: new Date() },
      });

    for (const member of members.slice(1)) {
      await tx
        .insert(user)
        .values({
          id: member.userId,
          name: member.name,
          email: member.email,
          emailVerified: false,
        })
        .onConflictDoUpdate({
          target: user.id,
          set: { name: member.name, email: member.email, updatedAt: new Date() },
        });
    }

    for (const member of members) {
      await tx
        .insert(workspaceMembers)
        .values({ workspaceId: ids.workspace, userId: member.userId, role: member.role })
        .onConflictDoUpdate({
          target: [workspaceMembers.workspaceId, workspaceMembers.userId],
          set: { role: member.role, updatedAt: new Date() },
        });
    }

    const teamRows = [
      {
        id: ids.teams.product,
        name: 'Product',
        slug: 'product',
        description: 'Roadmap, planning, and quality',
        color: '#C48A1E',
      },
      {
        id: ids.teams.design,
        name: 'Design',
        slug: 'design',
        description: 'Product design and research',
        color: '#8662C9',
      },
      {
        id: ids.teams.engineering,
        name: 'Engineering',
        slug: 'engineering',
        description: 'Web, mobile, and platform engineering',
        color: '#3B82C4',
      },
      {
        id: ids.teams.marketing,
        name: 'Marketing',
        slug: 'marketing',
        description: 'Campaigns, content, and growth',
        color: '#C54B78',
      },
    ];
    for (const team of teamRows) {
      await tx
        .insert(teams)
        .values({ workspaceId: ids.workspace, ...team })
        .onConflictDoUpdate({
          target: teams.id,
          set: { ...team, updatedAt: new Date() },
        });
    }

    const teamAssignments = [
      [ids.teams.product, [owner.id, ids.users.sarah, ids.users.priya]],
      [ids.teams.design, [ids.users.sarah, ids.users.emma]],
      [ids.teams.engineering, [ids.users.john, ids.users.marcus]],
      [ids.teams.marketing, [ids.users.priya, ids.users.emma]],
    ] as const;
    for (const [teamId, userIds] of teamAssignments) {
      for (const userId of userIds) {
        await tx.insert(teamMembers).values({ workspaceId: ids.workspace, teamId, userId }).onConflictDoNothing();
      }
    }

    const projectRows = [
      {
        id: ids.projects.web,
        key: 'WEB',
        name: 'Website Redesign',
        description: 'Refresh the marketing site and shared component system.',
        icon: 'globe',
        color: '#5A67D8',
        status: 'active' as const,
        visibility: 'workspace' as const,
        teamId: ids.teams.design,
        leadUserId: ids.users.sarah,
        startDate: daysFromNow(-30),
        dueDate: daysFromNow(24),
        createdByUserId: owner.id,
      },
      {
        id: ids.projects.mobile,
        key: 'MOB',
        name: 'Mobile App',
        description: 'Build a reliable field-team app with offline sync.',
        icon: 'smartphone',
        color: '#3B82C4',
        status: 'active' as const,
        visibility: 'workspace' as const,
        teamId: ids.teams.engineering,
        leadUserId: ids.users.john,
        startDate: daysFromNow(-45),
        dueDate: daysFromNow(52),
        createdByUserId: owner.id,
      },
      {
        id: ids.projects.marketing,
        key: 'MKT',
        name: 'Marketing Campaign',
        description: 'Coordinate a cross-channel product awareness launch.',
        icon: 'megaphone',
        color: '#C54B78',
        status: 'planning' as const,
        visibility: 'workspace' as const,
        teamId: ids.teams.marketing,
        leadUserId: ids.users.priya,
        startDate: daysFromNow(-10),
        dueDate: daysFromNow(40),
        createdByUserId: owner.id,
      },
    ];
    for (const project of projectRows) {
      await tx
        .insert(projects)
        .values({ workspaceId: ids.workspace, ...project })
        .onConflictDoUpdate({ target: projects.id, set: { ...project, updatedAt: new Date() } });
    }

    const projectAssignments = [
      [ids.projects.web, [owner.id, ids.users.sarah, ids.users.john, ids.users.emma]],
      [ids.projects.mobile, [owner.id, ids.users.john, ids.users.emma, ids.users.marcus]],
      [ids.projects.marketing, [owner.id, ids.users.emma, ids.users.priya]],
    ] as const;
    for (const [projectId, userIds] of projectAssignments) {
      for (const userId of userIds) {
        await tx.insert(projectMembers).values({ workspaceId: ids.workspace, projectId, userId }).onConflictDoNothing();
      }
    }

    const issueRows = [
      {
        id: ids.issues.navigation,
        identifier: 'WEB-101',
        projectId: ids.projects.web,
        title: 'Audit the current site navigation',
        description: 'Map the top tasks for new and returning customers.',
        status: 'done' as const,
        priority: 'high' as const,
        assigneeUserId: ids.users.sarah,
        dueDate: daysFromNow(-12),
        labels: ['research'],
        estimateMinutes: 480,
      },
      {
        id: ids.issues.wireframes,
        identifier: 'WEB-102',
        projectId: ids.projects.web,
        title: 'Review responsive homepage wireframes',
        description: 'Check desktop, tablet, and mobile layouts before handoff.',
        status: 'in_review' as const,
        priority: 'high' as const,
        assigneeUserId: ids.users.sarah,
        dueDate: daysFromNow(1),
        labels: ['design'],
        estimateMinutes: 1_440,
      },
      {
        id: ids.issues.onboarding,
        identifier: 'WEB-103',
        projectId: ids.projects.web,
        title: 'Design mobile onboarding screens',
        description: 'Cover the welcome, permission, and empty states.',
        status: 'in_progress' as const,
        priority: 'urgent' as const,
        assigneeUserId: ids.users.emma,
        dueDate: daysFromNow(-1),
        labels: ['design', 'mobile'],
        estimateMinutes: 1_440,
      },
      {
        id: ids.issues.push,
        identifier: 'MOB-104',
        projectId: ids.projects.mobile,
        title: 'Add push notification delivery',
        description: 'Define delivery retries and user preference handling.',
        status: 'in_progress' as const,
        priority: 'high' as const,
        assigneeUserId: ids.users.marcus,
        dueDate: daysFromNow(6),
        labels: ['backend'],
        estimateMinutes: 2_400,
      },
      {
        id: ids.issues.campaign,
        identifier: 'MKT-105',
        projectId: ids.projects.marketing,
        title: 'Approve the product campaign brief',
        description: 'Confirm audience, channel mix, and launch date.',
        status: 'todo' as const,
        priority: 'medium' as const,
        assigneeUserId: ids.users.priya,
        dueDate: daysFromNow(4),
        labels: ['content', 'growth'],
        estimateMinutes: 240,
      },
      {
        id: ids.issues.emailCopy,
        identifier: 'MKT-106',
        projectId: ids.projects.marketing,
        title: 'Draft the launch email sequence',
        description: 'Prepare the announcement and two follow-up messages.',
        status: 'backlog' as const,
        priority: 'low' as const,
        assigneeUserId: ids.users.priya,
        dueDate: daysFromNow(9),
        labels: ['content'],
        estimateMinutes: 960,
      },
    ];
    for (const issue of issueRows) {
      await tx
        .insert(issues)
        .values({ workspaceId: ids.workspace, createdByUserId: owner.id, ...issue })
        .onConflictDoUpdate({
          target: issues.id,
          set: { ...issue, updatedAt: new Date() },
        });
    }

    const commentRows = [
      {
        id: '60000000-0000-4000-8000-000000000001',
        issueId: ids.issues.wireframes,
        authorUserId: ids.users.emma,
        body: 'The tablet layout looks balanced now. I added the revised logo strip to the design file.',
      },
      {
        id: '60000000-0000-4000-8000-000000000002',
        issueId: ids.issues.push,
        authorUserId: ids.users.john,
        body: 'The delivery contract includes an idempotency key so retries do not send duplicates.',
      },
    ];
    for (const comment of commentRows) {
      await tx
        .insert(issueComments)
        .values({ workspaceId: ids.workspace, ...comment })
        .onConflictDoUpdate({ target: issueComments.id, set: { body: comment.body, updatedAt: new Date() } });
    }

    const now = new Date();
    await tx
      .insert(activities)
      .values([
        {
          id: '70000000-0000-4000-8000-000000000001',
          workspaceId: ids.workspace,
          actorUserId: ids.users.sarah,
          action: 'completed',
          summary: 'Sarah completed the navigation audit',
          issueId: ids.issues.navigation,
          projectId: ids.projects.web,
          createdAt: hoursFromNow(-26),
        },
        {
          id: '70000000-0000-4000-8000-000000000002',
          workspaceId: ids.workspace,
          actorUserId: ids.users.marcus,
          action: 'updated',
          summary: 'Marcus added retry notes to push notifications',
          issueId: ids.issues.push,
          projectId: ids.projects.mobile,
          createdAt: hoursFromNow(-3),
        },
      ])
      .onConflictDoNothing();

    for (const member of members) {
      await tx
        .insert(userPreferences)
        .values({ workspaceId: ids.workspace, userId: member.userId, preferences: { theme: 'system' } })
        .onConflictDoUpdate({
          target: [userPreferences.workspaceId, userPreferences.userId],
          set: { preferences: { theme: 'system' }, updatedAt: new Date() },
        });
    }
    await tx
      .insert(savedViews)
      .values({
        id: '71000000-0000-4000-8000-000000000001',
        workspaceId: ids.workspace,
        userId: owner.id,
        projectId: ids.projects.web,
        name: 'High priority',
        viewType: 'list',
        configuration: { filters: [{ field: 'priority', operator: 'in', values: ['urgent', 'high'] }] },
      })
      .onConflictDoUpdate({
        target: savedViews.id,
        set: { configuration: { filters: [{ field: 'priority', operator: 'in', values: ['urgent', 'high'] }] } },
      });

    await tx
      .insert(calendarEvents)
      .values([
        {
          id: ids.events.designReview,
          workspaceId: ids.workspace,
          projectId: ids.projects.web,
          source: 'manual',
          title: 'Design review',
          startsAt: hoursFromNow(28),
          endsAt: hoursFromNow(29),
          timezone: 'America/Los_Angeles',
          location: 'Studio room 2',
          attendees: [
            { email: members[1]!.email, name: members[1]!.name },
            { email: members[3]!.email, name: members[3]!.name },
          ],
          createdByUserId: owner.id,
        },
        {
          id: ids.events.sprintPlanning,
          workspaceId: ids.workspace,
          projectId: ids.projects.mobile,
          source: 'meeting',
          title: 'Mobile sprint planning',
          startsAt: hoursFromNow(74),
          endsAt: hoursFromNow(75),
          timezone: 'Asia/Singapore',
          location: 'Video call',
          attendees: [
            { email: members[2]!.email, name: members[2]!.name },
            { email: members[5]!.email, name: members[5]!.name },
          ],
          createdByUserId: owner.id,
        },
      ])
      .onConflictDoUpdate({ target: calendarEvents.id, set: { updatedAt: now } });

    await tx
      .insert(meetings)
      .values({
        id: ids.meeting,
        workspaceId: ids.workspace,
        calendarEventId: ids.events.sprintPlanning,
        projectId: ids.projects.mobile,
        status: 'scheduled',
        startsAt: hoursFromNow(74),
        endsAt: hoursFromNow(75),
        agenda: 'Review offline sync risks and agree on the next delivery slice.',
        attendees: [
          { email: members[2]!.email, name: members[2]!.name },
          { email: members[5]!.email, name: members[5]!.name },
        ],
        meetingUrl: 'https://meet.example.invalid/mobile-sprint-planning',
        brief: 'Review offline data conflicts, notification reliability, and the beta timeline.',
        createdByUserId: owner.id,
      })
      .onConflictDoUpdate({ target: meetings.id, set: { agenda: 'Review offline sync risks and agree on the next delivery slice.' } });

    await tx
      .insert(mailboxes)
      .values({
        id: ids.mailbox,
        workspaceId: ids.workspace,
        name: 'Operations inbox',
        emailAddress: mailboxAddress,
        username: mailboxAddress,
        imapHost: 'imap.example.invalid',
        imapPort: 993,
        imapSecure: true,
        smtpHost: 'smtp.example.invalid',
        smtpPort: 465,
        smtpSecure: true,
        encryptedCredential: encrypted.ciphertext,
        credentialIv: encrypted.iv,
        credentialAuthTag: encrypted.authTag,
        pollingIntervalMinutes: 15,
        autoTriage: false,
        isActive: false,
        lastErrorSummary: 'Seed mailbox placeholder; configure a real provider before enabling.',
        createdByUserId: owner.id,
      })
      .onConflictDoNothing();

    const messageId = '<seed-mobile-planning@gr8rstudio.local>';
    await tx
      .insert(emails)
      .values({
        id: ids.email,
        workspaceId: ids.workspace,
        mailboxId: ids.mailbox,
        messageId,
        fromAddress: members[2]!.email,
        toAddresses: [mailboxAddress],
        subject: 'Agenda for mobile sprint planning',
        bodyText: 'Please review the offline sync risks before our planning session.',
        receivedAt: hoursFromNow(-5),
        triageStatus: 'action_needed',
        triageResult: { category: 'meeting_preparation', confidence: 0.94 },
        linkedIssueId: ids.issues.push,
        linkedMeetingId: ids.meeting,
      })
      .onConflictDoUpdate({
        target: [emails.mailboxId, emails.messageId],
        set: { triageStatus: 'action_needed', linkedMeetingId: ids.meeting },
      });

    await tx
      .update(meetings)
      .set({ sourceEmailId: ids.email })
      .where(and(eq(meetings.workspaceId, ids.workspace), eq(meetings.id, ids.meeting)));

    await tx.update(workspaces).set({ nextIssueNumber: 110, updatedAt: new Date() }).where(eq(workspaces.id, ids.workspace));
  });

  console.info(`Seeded workspace ${ids.workspace} with ${members.length} members and demo project data.`);
}

seed()
  .catch(error => {
    console.error('Seed failed:', error instanceof Error ? error.message : 'Unexpected seed failure.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
