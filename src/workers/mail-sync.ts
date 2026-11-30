import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { simpleParser } from 'mailparser';
import { db } from '../db';
import { agentRuns, calendarEvents, emails, issues, mailboxes, meetings } from '../db/schema';
import { decryptSecret } from '../lib/crypto';
import { parseCalendarEvents, type ImportedCalendarEvent } from '../lib/ics';
import { classifyEmailWithLLM, type EmailClassification } from '../lib/llm';
import { createImapClient } from '../lib/mail';

type SyncResult = { mailboxId: string; scanned: number; inserted: number };
type MailboxRow = typeof mailboxes.$inferSelect;

const inFlight = new Map<string, Promise<SyncResult>>();

function emailAddresses(value: { value: Array<{ address?: string }> } | Array<{ value: Array<{ address?: string }> }> | undefined): string[] {
  if (!value) return [];
  const groups = Array.isArray(value) ? value : [value];
  return groups.flatMap(group => group.value.map(entry => entry.address?.trim()).filter((address): address is string => Boolean(address)));
}

function mailboxSettings(mailbox: MailboxRow) {
  return {
    imapHost: mailbox.imapHost,
    imapPort: mailbox.imapPort,
    imapSecure: mailbox.imapSecure,
    smtpHost: mailbox.smtpHost,
    smtpPort: mailbox.smtpPort,
    smtpSecure: mailbox.smtpSecure,
    username: mailbox.username,
    password: decryptSecret(mailbox.encryptedPassword),
  };
}

function findCalendarEvents(attachments: Array<{ contentType?: string; filename?: string; content: Buffer }>): ImportedCalendarEvent[] {
  const calendarAttachments = attachments.filter(item =>
    item.contentType?.toLowerCase().includes('text/calendar') || item.filename?.toLowerCase().endsWith('.ics'),
  );
  return calendarAttachments.flatMap(attachment => {
    if (attachment.content.byteLength > 1_000_000) return [];
    try {
      return parseCalendarEvents(attachment.content.toString('utf8'));
    } catch {
      // Keep the email visible in Inbox even if one calendar attachment is malformed.
      return [];
    }
  });
}

async function recordRun(mailbox: MailboxRow, status: 'success' | 'failed', summary: string, metadata: Record<string, unknown>) {
  await db.insert(agentRuns).values({
    id: randomUUID(),
    workspaceId: mailbox.workspaceId,
    runKind: 'email_triage',
    status,
    summary,
    metadata,
    finishedAt: new Date(),
  });
}

async function persistEmail(mailbox: MailboxRow, data: {
  messageId: string;
  subject: string;
  fromAddress: string;
  toAddresses: string[];
  bodyText: string;
  hasIcsInvite: boolean;
  invites: ImportedCalendarEvent[];
  triage: EmailClassification | null;
  receivedAt: Date;
}): Promise<boolean> {
  const emailId = randomUUID();
  const triageCategory = data.invites.length && mailbox.autoSyncSchedule ? 'meeting_invite' : data.triage?.category || 'unprocessed';
  const draftReply = mailbox.autoDraftReply ? data.triage?.draftReply || null : null;

  return db.transaction(async tx => {
    const inserted = await tx
      .insert(emails)
      .values({
        id: emailId,
        mailboxId: mailbox.id,
        messageId: data.messageId,
        subject: data.subject,
        fromAddress: data.fromAddress,
        toAddresses: data.toAddresses,
        bodyText: data.bodyText.slice(0, 10_000),
        hasIcsInvite: data.hasIcsInvite,
        triageCategory,
        draftReply,
        linkedIssueId: null,
        linkedMeetingId: null,
        receivedAt: data.receivedAt,
      })
      .onConflictDoNothing()
      .returning({ id: emails.id });

    if (inserted.length === 0) return false;

    let linkedMeetingId: string | null = null;
    if (mailbox.autoSyncSchedule) {
      for (const invite of data.invites) {
        let [event] = invite.uid
          ? await tx
              .select()
              .from(calendarEvents)
              .where(and(eq(calendarEvents.workspaceId, mailbox.workspaceId), eq(calendarEvents.icsUid, invite.uid)))
              .limit(1)
          : [];

        if (!event) {
          const eventId = randomUUID();
          const [createdEvent] = await tx
            .insert(calendarEvents)
            .values({
              id: eventId,
              workspaceId: mailbox.workspaceId,
              projectId: mailbox.projectId,
              kind: invite.kind,
              title: invite.title,
              description: invite.description || data.bodyText.slice(0, 1_000),
              locationOrLink: invite.locationOrLink,
              startTime: invite.startTime,
              endTime: invite.endTime,
              timezone: invite.timezone,
              icsUid: invite.uid,
              sourceEmailId: emailId,
            })
            .returning();
          event = createdEvent;
        }

        const [existingMeeting] = await tx
          .select({ id: meetings.id })
          .from(meetings)
          .where(eq(meetings.calendarEventId, event.id))
          .limit(1);
        if (existingMeeting) {
          linkedMeetingId ||= existingMeeting.id;
        } else {
          const newMeetingId = randomUUID();
          await tx.insert(meetings).values({
            id: newMeetingId,
            workspaceId: mailbox.workspaceId,
            projectId: mailbox.projectId,
            calendarEventId: event.id,
            sourceEmailId: emailId,
            title: invite.title,
            agenda: invite.description || data.bodyText.slice(0, 1_000),
            meetingUrl: invite.locationOrLink,
            startTime: invite.startTime,
            endTime: invite.endTime,
            attendees: invite.attendees.length ? invite.attendees : data.fromAddress ? [data.fromAddress] : [],
          });
          linkedMeetingId ||= newMeetingId;
        }
      }
    }

    let linkedIssueId: string | null = null;
    if (data.triage?.category === 'actionable_task' && mailbox.autoCreateIssue) {
      linkedIssueId = randomUUID();
      const issueKey = `ZYT-${linkedIssueId.slice(0, 8).toUpperCase()}`;
      await tx.insert(issues).values({
        id: linkedIssueId,
        workspaceId: mailbox.workspaceId,
        projectId: mailbox.projectId,
        identifier: issueKey,
        title: data.triage.suggestedTitle || data.subject,
        description: `From: ${data.fromAddress}\n\n${data.bodyText.slice(0, 4_000)}`,
        status: 'todo',
        priority: data.triage.priority || 'medium',
        assigneeName: null,
        sourceType: 'email',
        sourceRefId: emailId,
      });
    }

    await tx
      .update(emails)
      .set({ linkedIssueId, linkedMeetingId })
      .where(eq(emails.id, emailId));
    return true;
  });
}

export async function syncMailbox(mailboxId: string): Promise<SyncResult> {
  const current = inFlight.get(mailboxId);
  if (current) return current;
  const work = syncMailboxOnce(mailboxId).finally(() => inFlight.delete(mailboxId));
  inFlight.set(mailboxId, work);
  return work;
}

async function syncMailboxOnce(mailboxId: string): Promise<SyncResult> {
  const [mailbox] = await db.select().from(mailboxes).where(eq(mailboxes.id, mailboxId)).limit(1);
  if (!mailbox || !mailbox.isActive) return { mailboxId, scanned: 0, inserted: 0 };

  const client = createImapClient(mailboxSettings(mailbox));
  let connected = false;
  let lock: Awaited<ReturnType<typeof client.getMailboxLock>> | undefined;
  let scanned = 0;
  let inserted = 0;
  let checkpoint = mailbox.lastUid || 0;

  try {
    await client.connect();
    connected = true;
    lock = await client.getMailboxLock('INBOX');
    const selectedMailbox = client.mailbox && typeof client.mailbox === 'object' ? client.mailbox : undefined;
    const currentUidValidity = selectedMailbox?.uidValidity == null ? mailbox.uidValidity : String(selectedMailbox.uidValidity);
    if (mailbox.uidValidity && currentUidValidity && mailbox.uidValidity !== currentUidValidity) checkpoint = 0;
    const searchResult = await client.search({ uid: `${checkpoint + 1}:*` }, { uid: true });
    if (searchResult === false) throw new Error('Mailbox search failed.');
    const uids = searchResult;

    for (const uid of uids.sort((a, b) => a - b)) {
      const message = await client.fetchOne(uid, { source: true }, { uid: true });
      if (message === false || message === null || !message.source) {
        checkpoint = Math.max(checkpoint, uid);
        await db
          .update(mailboxes)
          .set({ lastUid: checkpoint, uidValidity: currentUidValidity, lastSyncedAt: new Date() })
          .where(eq(mailboxes.id, mailbox.id));
        continue;
      }
      const parsed = await simpleParser(message.source);
      const messageId = parsed.messageId?.trim() || `${mailbox.id}-${uid}`;
      const subject = (parsed.subject || '(No Subject)').slice(0, 300);
      const fromAddress = emailAddresses(parsed.from)[0] || 'unknown@sender';
      const toAddresses = emailAddresses(parsed.to).slice(0, 25);
      const bodyText = (parsed.text || '').slice(0, 10_000);
      const hasIcsInvite = parsed.attachments.some(item =>
        item.contentType?.toLowerCase().includes('text/calendar') || item.filename?.toLowerCase().endsWith('.ics'),
      );
      const invites = findCalendarEvents(parsed.attachments);

      let triage: EmailClassification | null = null;
      try {
        triage = await classifyEmailWithLLM({ subject, fromAddress, bodyText });
      } catch {
        // Preserve the message for human triage when the model is unavailable or malformed.
      }

      const wasInserted = await persistEmail(mailbox, {
        messageId,
        subject,
        fromAddress,
        toAddresses,
        bodyText,
        hasIcsInvite,
        invites,
        triage,
        receivedAt: parsed.date && Number.isFinite(parsed.date.getTime()) ? parsed.date : new Date(),
      });

      scanned += 1;
      if (wasInserted) inserted += 1;
      checkpoint = Math.max(checkpoint, uid);
      await db
        .update(mailboxes)
        .set({ lastUid: checkpoint, uidValidity: currentUidValidity, lastSyncedAt: new Date() })
        .where(eq(mailboxes.id, mailbox.id));
      await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
    }

    await db
      .update(mailboxes)
      .set({ lastUid: checkpoint, uidValidity: currentUidValidity, lastSyncedAt: new Date() })
      .where(eq(mailboxes.id, mailbox.id));
    await recordRun(mailbox, 'success', `Synced ${inserted} new message(s) from ${mailbox.label}.`, { scanned, inserted });
    return { mailboxId, scanned, inserted };
  } catch (error) {
    await recordRun(mailbox, 'failed', `Mailbox sync failed for ${mailbox.label}; the job will retry.`, { scanned, inserted });
    throw error;
  } finally {
    lock?.release();
    if (connected) await client.logout().catch(() => undefined);
  }
}

export async function syncAllMailboxes(): Promise<SyncResult[]> {
  const activeMailboxes = await db.select().from(mailboxes).where(eq(mailboxes.isActive, true));
  const results: SyncResult[] = [];
  let failures = 0;
  for (const mailbox of activeMailboxes) {
    try {
      results.push(await syncMailbox(mailbox.id));
    } catch {
      failures += 1;
    }
  }
  if (failures) throw new Error(`Mailbox sync failed for ${failures} mailbox(es).`);
  return results;
}
