import PgBoss from 'pg-boss';
import { syncAllMailboxes, syncMailbox } from './mail-sync';
import { extractTasksFromMeetingTranscript, generateMeetingBrief, generateUpcomingPreMeetingBriefs } from './meeting';

type MailboxSyncJob = { mailboxId: string };
type MeetingJob = { meetingId: string };
type Job<T> = { data: T };

const queues = {
  mailboxSync: 'mailbox.sync',
  mailboxSyncAll: 'mailbox.sync-all',
  meetingBrief: 'meeting.brief',
  meetingBriefScan: 'meeting.brief-scan',
  transcriptExtract: 'meeting.transcript-extract',
} as const;

let boss: PgBoss | undefined;
let starting: Promise<PgBoss> | undefined;
let workersStarted = false;

function connectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must be configured for background jobs.');
  return url;
}

async function getBoss(): Promise<PgBoss> {
  if (boss) return boss;
  if (!starting) {
    starting = (async () => {
      const instance = new PgBoss({ connectionString: connectionString() });
      await instance.start();
      boss = instance;
      return instance;
    })().finally(() => {
      starting = undefined;
    });
  }
  return starting;
}

export async function enqueueMailboxSync(mailboxId: string): Promise<string | null> {
  const client = await getBoss();
  return client.send(queues.mailboxSync, { mailboxId }, { singletonKey: mailboxId, singletonSeconds: 60 });
}

export async function enqueueMeetingBrief(meetingId: string, startTime: Date): Promise<string | null> {
  const client = await getBoss();
  const scheduledAt = new Date(Math.max(Date.now(), startTime.getTime() - 15 * 60_000));
  return client.send(
    queues.meetingBrief,
    { meetingId },
    { startAfter: scheduledAt, singletonKey: `meeting-brief:${meetingId}`, singletonSeconds: 15 * 60 },
  );
}

export async function enqueueTranscriptExtraction(meetingId: string): Promise<string | null> {
  const client = await getBoss();
  return client.send(queues.transcriptExtract, { meetingId }, { singletonKey: `meeting-transcript:${meetingId}`, singletonSeconds: 60 });
}

function batch<T>(jobs: Job<T>[] | Job<T>): Job<T>[] {
  return Array.isArray(jobs) ? jobs : [jobs];
}

export async function startWorkers(): Promise<void> {
  if (workersStarted) return;
  const client = await getBoss();
  await client.work(queues.mailboxSync, async jobs => {
    for (const job of batch(jobs as Job<MailboxSyncJob>[] | Job<MailboxSyncJob>)) {
      await syncMailbox(job.data.mailboxId);
    }
  });
  await client.work(queues.mailboxSyncAll, async () => {
    await syncAllMailboxes();
  });
  await client.work(queues.meetingBrief, async jobs => {
    for (const job of batch(jobs as Job<MeetingJob>[] | Job<MeetingJob>)) {
      await generateMeetingBrief(job.data.meetingId);
    }
  });
  await client.work(queues.meetingBriefScan, async () => {
    await generateUpcomingPreMeetingBriefs();
  });
  await client.work(queues.transcriptExtract, async jobs => {
    for (const job of batch(jobs as Job<MeetingJob>[] | Job<MeetingJob>)) {
      await extractTasksFromMeetingTranscript(job.data.meetingId);
    }
  });

  await client.schedule(queues.mailboxSyncAll, '*/5 * * * *');
  await client.schedule(queues.meetingBriefScan, '* * * * *');
  workersStarted = true;
}

export async function stopWorkers(): Promise<void> {
  if (!boss) return;
  await boss.stop({ graceful: true, timeout: 30_000 });
  boss = undefined;
  workersStarted = false;
}
