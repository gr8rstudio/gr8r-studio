import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import {
  agentRuns,
  calendarEvents,
  issues,
  meetings,
  projectMembers,
  projects,
  teamMembers,
  teams,
  user,
  workspaceMembers,
  workspaces,
} from './schema';
import { getAuth } from '@/lib/auth';

const seedWorkspaceId = '10000000-0000-4000-8000-000000000001';
const seedTeamId = '10000000-0000-4000-8000-000000000002';
const seedProjectId = '10000000-0000-4000-8000-000000000003';
const seedIssueId = '10000000-0000-4000-8000-000000000004';
const seedEventId = '10000000-0000-4000-8000-000000000005';
const seedMeetingId = '10000000-0000-4000-8000-000000000006';
const seedRunId = '10000000-0000-4000-8000-000000000007';
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

async function seed() {
  const email = process.env.ZYT_SEED_EMAIL ?? 'demo@zyt.local';
  const password = process.env.ZYT_SEED_PASSWORD;
  if (!password || password.length < 12) {
    throw new Error('Set ZYT_SEED_PASSWORD to a unique password of at least 12 characters before seeding.');
  }

  const [existingUser] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  let userId = existingUser?.id;
  if (!userId) {
    const registration = await getAuth().api.signUpEmail({
      body: { name: 'ZYT Demo Member', email, password },
    });
    if (!registration.user?.id) {
      throw new Error('Better Auth did not return the seeded user.');
    }
    userId = registration.user.id;
  }

  await db.insert(workspaces).values({
    id: seedWorkspaceId,
    name: 'ZYT Demo Workspace',
    slug: 'zyt-demo',
  }).onConflictDoNothing();

  await db.insert(workspaceMembers).values({
    workspaceId: seedWorkspaceId,
    userId,
    role: 'owner',
  }).onConflictDoNothing();

  await db.insert(teams).values({
    id: seedTeamId,
    workspaceId: seedWorkspaceId,
    name: 'Product & Engineering',
    key: 'PE',
    description: 'The team building the ZYT workspace.',
  }).onConflictDoNothing();

  await db.insert(teamMembers).values({
    workspaceId: seedWorkspaceId,
    teamId: seedTeamId,
    userId,
  }).onConflictDoNothing();

  await db.insert(projects).values({
    id: seedProjectId,
    workspaceId: seedWorkspaceId,
    teamId: seedTeamId,
    key: 'AUT',
    name: 'Autopilot Workspace',
    description: 'A sample project with tasks, a meeting, and a calendar event.',
    status: 'active',
    defaultView: 'board',
    startDate: addDays(new Date(), -7),
    targetDate: addDays(new Date(), 30),
  }).onConflictDoNothing();

  await db.insert(projectMembers).values({
    workspaceId: seedWorkspaceId,
    projectId: seedProjectId,
    userId,
  }).onConflictDoNothing();

  await db.insert(issues).values({
    id: seedIssueId,
    workspaceId: seedWorkspaceId,
    projectId: seedProjectId,
    identifier: 'AUT-1',
    title: 'Review the mailbox sync design',
    description: 'Confirm the mailbox connection, encryption, and retry behavior before enabling a mailbox.',
    status: 'todo',
    priority: 'high',
    assigneeId: userId,
    dueDate: addDays(new Date(), 3),
    sourceType: 'manual',
    labels: ['backend', 'security'],
    position: 0,
  }).onConflictDoNothing();

  const startTime = addDays(new Date(), 1);
  startTime.setHours(10, 0, 0, 0);
  const endTime = new Date(startTime.getTime() + 45 * 60 * 1000);

  await db.insert(calendarEvents).values({
    id: seedEventId,
    workspaceId: seedWorkspaceId,
    projectId: seedProjectId,
    kind: 'meeting',
    title: 'ZYT weekly planning',
    description: 'Review open work and agree on the next set of priorities.',
    startTime,
    endTime,
    timezone: 'UTC',
  }).onConflictDoNothing();

  await db.insert(meetings).values({
    id: seedMeetingId,
    workspaceId: seedWorkspaceId,
    projectId: seedProjectId,
    calendarEventId: seedEventId,
    title: 'ZYT weekly planning',
    agenda: 'Review open work and agree on the next set of priorities.',
    startTime,
    endTime,
    attendees: [email],
  }).onConflictDoNothing();

  await db.insert(agentRuns).values({
    id: seedRunId,
    workspaceId: seedWorkspaceId,
    runKind: 'meeting_brief',
    status: 'success',
    summary: 'Seeded sample meeting data for the Activity view.',
    metadata: { source: 'seed' },
    finishedAt: new Date(),
  }).onConflictDoNothing();

  console.info(`Seeded ZYT demo workspace for ${email}.`);
}

seed()
  .catch(error => {
    console.error('ZYT seed failed:', error instanceof Error ? error.message : 'unknown error');
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
