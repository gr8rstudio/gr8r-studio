import { PgBoss, type Job } from 'pg-boss';
import { extractTasksFromMeetingTranscript, generateUpcomingPreMeetingBriefs, prepareMeetingBrief } from './meeting.worker.js';
import { sendApprovedDraft, syncAllMailboxes, syncMailboxJob } from './mail-sync.worker.js';

type SendDraftPayload = { emailId: string; workspaceId: string };
type ExtractPayload = { meetingId: string; workspaceId: string };
type BriefPayload = { meetingId: string; workspaceId: string };
type SyncMailboxPayload = { mailboxId: string; workspaceId: string };

let boss: PgBoss | null = null;
let starting: Promise<PgBoss | null> | null = null;

export async function startWorkers(): Promise<PgBoss | null> {
  if (!process.env.DATABASE_URL) return null;
  if (boss) return boss;
  if (starting) return starting;

  starting = (async () => {
    const queue = new PgBoss({ connectionString: process.env.DATABASE_URL! });
    queue.on('error', error => console.error('[workers] pg-boss error', error));
    await queue.start();
    await queue.work('zyt.mail.sync', async () => syncAllMailboxes());
    await queue.work('zyt.meeting.briefs', async () => generateUpcomingPreMeetingBriefs());
    await queue.work<BriefPayload>('zyt.meeting.brief-one', async (jobs: Job<BriefPayload>[]) => {
      for (const job of jobs) await prepareMeetingBrief(job.data);
    });
    await queue.work<SendDraftPayload>('zyt.mail.send-draft', async (jobs: Job<SendDraftPayload>[]) => {
      for (const job of jobs) await sendApprovedDraft(job.data);
    });
    await queue.work<SyncMailboxPayload>('zyt.mail.sync-one', async (jobs: Job<SyncMailboxPayload>[]) => {
      for (const job of jobs) await syncMailboxJob(job.data);
    });
    await queue.work<ExtractPayload>('zyt.meeting.extract-actions', async (jobs: Job<ExtractPayload>[]) => {
      for (const job of jobs) await extractTasksFromMeetingTranscript(job.data);
    });
    await queue.schedule('zyt.mail.sync', '*/5 * * * *');
    await queue.schedule('zyt.meeting.briefs', '* * * * *');
    boss = queue;
    console.info('[workers] PostgreSQL-backed jobs are running.');
    return queue;
  })();

  try {
    return await starting;
  } finally {
    starting = null;
  }
}

export async function enqueueJob(name: string, data: object) {
  const queue = boss ?? (await startWorkers());
  if (!queue) throw new Error('PostgreSQL is required to enqueue background work.');
  return queue.send(name, data);
}

export async function stopWorkers() {
  if (!boss) return;
  const queue = boss;
  boss = null;
  await queue.stop({ graceful: true, timeout: 10_000 });
}
