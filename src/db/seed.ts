import 'dotenv/config';
import { hashPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { closeDatabase, db } from './index.js';
import { accounts, agentRuns, calendarEvents, emails, issues, mailboxes, meetings, projects, teams, users, workspaceMembers, workspaces } from './schema.js';
import { currentMemberId, previewWorkspace } from '../data/fixtures.js';
import { encryptCredential } from '../lib/crypto.js';

async function seed() {
  const email = (process.env.SEED_OWNER_EMAIL || 'amina@zyt.tools').trim().toLowerCase();
  const password = process.env.SEED_OWNER_PASSWORD;
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before seeding.');
  if (!password || password.length < 10 || password === 'change-this-before-seeding') {
    throw new Error('Set SEED_OWNER_PASSWORD to a private password of at least 10 characters before seeding.');
  }

  const [existingWorkspace] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.slug, previewWorkspace.workspace.slug)).limit(1);
  if (existingWorkspace) {
    console.info(`Workspace ${previewWorkspace.workspace.slug} already exists; leaving its data unchanged.`);
    return;
  }

  const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const userId = existingUser?.id ?? crypto.randomUUID();
  const [owner] = previewWorkspace.members.filter(member => member.id === currentMemberId);
  if (!owner) throw new Error('The preview workspace is missing its owner member.');

  await db.transaction(async tx => {
    if (!existingUser) {
      await tx.insert(users).values({
        id: userId,
        name: owner.name,
        email,
        emailVerified: true,
      });
      await tx.insert(accounts).values({
        id: crypto.randomUUID(),
        accountId: userId,
        providerId: 'credential',
        userId,
        password: await hashPassword(password),
      });
    }

    await tx.insert(workspaces).values(previewWorkspace.workspace);
    await tx.insert(teams).values(
      previewWorkspace.teams.map(team => ({
        ...team,
        workspaceId: previewWorkspace.workspace.id,
      })),
    );
    await tx.insert(workspaceMembers).values(
      previewWorkspace.members.map(member => ({
        ...member,
        workspaceId: previewWorkspace.workspace.id,
        userId: member.id === currentMemberId ? userId : null,
      })),
    );
    await tx.insert(projects).values(
      previewWorkspace.projects.map(project => ({
        ...project,
        workspaceId: previewWorkspace.workspace.id,
        startDate: project.startDate ? new Date(project.startDate) : null,
        targetDate: project.targetDate ? new Date(project.targetDate) : null,
      })),
    );
    await tx.insert(issues).values(
      previewWorkspace.issues.map(issue => ({
        ...issue,
        workspaceId: previewWorkspace.workspace.id,
        createdBy: userId,
        dueDate: issue.dueDate ? new Date(issue.dueDate) : null,
      })),
    );
    await tx.insert(calendarEvents).values(
      previewWorkspace.calendarEvents.map(event => ({
        ...event,
        workspaceId: previewWorkspace.workspace.id,
        startsAt: new Date(event.startsAt),
        endsAt: new Date(event.endsAt),
      })),
    );
    await tx.insert(meetings).values(
      previewWorkspace.meetings.map(meeting => ({
        ...meeting,
        workspaceId: previewWorkspace.workspace.id,
        startsAt: new Date(meeting.startsAt),
        endsAt: new Date(meeting.endsAt),
      })),
    );
    await tx.insert(mailboxes).values({
      id: 'mailbox-ops',
      workspaceId: previewWorkspace.workspace.id,
      label: 'Operations inbox',
      emailAddress: 'ops@zyt.tools',
      imapHost: 'imap.unconfigured.invalid',
      imapPort: 993,
      smtpHost: 'smtp.unconfigured.invalid',
      smtpPort: 465,
      username: 'unconfigured',
      encryptedPassword: encryptCredential('disabled-seed-mailbox'),
      enabled: false,
      autoCreateIssue: false,
      autoDraftReply: true,
    });
    await tx.insert(emails).values(
      previewWorkspace.emails.map(emailRow => ({
        ...emailRow,
        workspaceId: previewWorkspace.workspace.id,
        mailboxId: 'mailbox-ops',
        messageId: `<${emailRow.id}@zyt.tools>`,
        receivedAt: new Date(emailRow.receivedAt),
        readAt: emailRow.readAt ? new Date(emailRow.readAt) : null,
      })),
    );
    await tx.insert(agentRuns).values(
      previewWorkspace.agentRuns.map(run => ({
        ...run,
        workspaceId: previewWorkspace.workspace.id,
        createdAt: new Date(run.createdAt),
        finishedAt: run.finishedAt ? new Date(run.finishedAt) : null,
      })),
    );
  });

  console.info(`Seeded ${previewWorkspace.workspace.name}. Sign in as ${email}.`);
}

seed()
  .catch(error => {
    console.error('[seed] failed', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
