import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import ICAL from 'ical.js';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { agentRuns, calendarEvents, emails, issues, mailboxes, meetings } from '../db/schema.js';
import { decryptCredential } from '../lib/crypto.js';
import { classifyEmail } from '../lib/llm.js';

type MailboxRow = typeof mailboxes.$inferSelect;
type ParsedInvite = {
  title: string;
  description: string;
  location: string | null;
  uid: string | null;
  startsAt: Date;
  endsAt: Date;
};

function identifier() {
  return `ZYT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

function parseInvite(value: string): ParsedInvite[] {
  let calendar: ICAL.Component;
  try {
    calendar = new ICAL.Component(ICAL.parse(value));
  } catch {
    return [];
  }
  return calendar.getAllSubcomponents('vevent').flatMap(component => {
    try {
      const event = new ICAL.Event(component);
      if (!event.startDate) return [];
      const startsAt = event.startDate.toJSDate();
      const endsAt = event.endDate?.toJSDate() ?? new Date(startsAt.getTime() + 60 * 60 * 1000);
      return [
        {
          title: event.summary || 'Calendar invitation',
          description: event.description || '',
          location: event.location || null,
          uid: event.uid || null,
          startsAt,
          endsAt,
        },
      ];
    } catch {
      return [];
    }
  });
}

async function ingestMessage(mailbox: MailboxRow, source: Buffer, uid: number) {
  const parsed = await simpleParser(source);
  const messageId = parsed.messageId?.trim() || `${mailbox.id}:${uid}`;
  const alreadyStored = await db
    .select({ id: emails.id })
    .from(emails)
    .where(and(eq(emails.mailboxId, mailbox.id), eq(emails.messageId, messageId)))
    .limit(1);
  if (alreadyStored.length) return;

  const fromObject = Array.isArray(parsed.from) ? parsed.from[0] : parsed.from;
  const fromAddress = fromObject?.value?.[0]?.address || 'unknown@invalid';
  const toObjects = Array.isArray(parsed.to) ? parsed.to : parsed.to ? [parsed.to] : [];
  const toAddresses = toObjects
    .flatMap(group => group.value)
    .map(address => address.address)
    .filter((address): address is string => Boolean(address));
  const subject = parsed.subject?.slice(0, 500) || '(no subject)';
  const bodyText = (parsed.text || '').slice(0, 20_000);
  const triage = await classifyEmail({ subject, fromAddress, bodyText });
  const inviteAttachment = parsed.attachments.find(
    attachment => attachment.contentType.toLowerCase() === 'text/calendar' || attachment.filename?.toLowerCase().endsWith('.ics'),
  );
  const invitations = inviteAttachment ? parseInvite(inviteAttachment.content.toString('utf8')) : [];
  let linkedMeetingId: string | null = null;
  let linkedIssueId: string | null = null;
  const emailRecordId = crypto.randomUUID();

  for (const invite of invitations.slice(0, 10)) {
    const eventId = crypto.randomUUID();
    const meetingId = crypto.randomUUID();
    await db
      .insert(calendarEvents)
      .values({
        id: eventId,
        workspaceId: mailbox.workspaceId,
        projectId: mailbox.projectId,
        title: invite.title,
        description: invite.description || bodyText.slice(0, 2000),
        location: invite.location,
        startsAt: invite.startsAt,
        endsAt: invite.endsAt,
        sourceType: 'email_ics',
        sourceRefId: messageId,
        icsUid: invite.uid,
      })
      .onConflictDoNothing();
    const [event] = invite.uid
      ? await db
          .select({ id: calendarEvents.id })
          .from(calendarEvents)
          .where(and(eq(calendarEvents.workspaceId, mailbox.workspaceId), eq(calendarEvents.icsUid, invite.uid)))
          .limit(1)
      : [{ id: eventId }];
    await db
      .insert(meetings)
      .values({
        id: meetingId,
        workspaceId: mailbox.workspaceId,
        projectId: mailbox.projectId,
        calendarEventId: event?.id ?? eventId,
        sourceEmailId: emailRecordId,
        title: invite.title,
        agenda: invite.description || bodyText.slice(0, 1000),
        meetingUrl: invite.location,
        attendees: [fromAddress],
        startsAt: invite.startsAt,
        endsAt: invite.endsAt,
      })
      .onConflictDoNothing();
    const [storedMeeting] = await db
      .select({ id: meetings.id })
      .from(meetings)
      .where(and(eq(meetings.workspaceId, mailbox.workspaceId), eq(meetings.calendarEventId, event?.id ?? eventId)))
      .limit(1);
    linkedMeetingId ??= storedMeeting?.id ?? meetingId;
  }

  if (!linkedMeetingId && triage.category === 'actionable_task' && mailbox.autoCreateIssue) {
    linkedIssueId = crypto.randomUUID();
    await db.insert(issues).values({
      id: linkedIssueId,
      workspaceId: mailbox.workspaceId,
      projectId: mailbox.projectId,
      identifier: identifier(),
      title: triage.suggestedTitle || subject,
      description: `From ${fromAddress}\n\n${bodyText}`,
      status: 'todo',
      priority: triage.priority,
      sourceType: 'email',
      sourceRefId: messageId,
    });
  }

  await db
    .insert(emails)
    .values({
      id: emailRecordId,
      workspaceId: mailbox.workspaceId,
      mailboxId: mailbox.id,
      messageId,
      subject,
      fromAddress,
      toAddresses,
      bodyText,
      bodyHtml: typeof parsed.html === 'string' ? parsed.html.slice(0, 40_000) : null,
      hasIcsInvite: invitations.length > 0,
      triageCategory: linkedMeetingId ? 'meeting_invite' : triage.category,
      draftReply: mailbox.autoDraftReply ? triage.draftReply || null : null,
      linkedIssueId,
      linkedMeetingId,
      receivedAt: parsed.date ?? new Date(),
    })
    .onConflictDoNothing();
}

async function syncMailbox(mailbox: MailboxRow) {
  const password = decryptCredential(mailbox.encryptedPassword);
  const client = new ImapFlow({
    host: mailbox.imapHost,
    port: mailbox.imapPort,
    secure: mailbox.imapPort === 993,
    auth: { user: mailbox.username, pass: password },
    logger: false,
    tls: { rejectUnauthorized: true },
  });
  let processed = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const unseen = await client.search({ seen: false }, { uid: true });
      const uids = Array.isArray(unseen) ? unseen.slice(-100) : [];
      for (const uid of uids) {
        const message = await client.fetchOne(String(uid), { uid: true, source: true }, { uid: true });
        if (!message || !Buffer.isBuffer(message.source)) continue;
        await ingestMessage(mailbox, message.source, uid);
        await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
        processed += 1;
      }
    } finally {
      lock.release();
    }
  } finally {
    if (client.usable) await client.logout().catch(() => undefined);
  }

  await db.update(mailboxes).set({ lastSyncedAt: new Date(), updatedAt: new Date() }).where(eq(mailboxes.id, mailbox.id));
  await db.insert(agentRuns).values({
    id: crypto.randomUUID(),
    workspaceId: mailbox.workspaceId,
    runKind: 'mail_sync',
    status: 'success',
    summary: `Synced ${processed} new message${processed === 1 ? '' : 's'} from ${mailbox.label}`,
    startedAt: new Date(),
    finishedAt: new Date(),
  });
}

export async function syncAllMailboxes() {
  const activeMailboxes = await db.select().from(mailboxes).where(eq(mailboxes.enabled, true));
  for (const mailbox of activeMailboxes) {
    try {
      await syncMailbox(mailbox);
    } catch (error) {
      await db.insert(agentRuns).values({
        id: crypto.randomUUID(),
        workspaceId: mailbox.workspaceId,
        runKind: 'mail_sync',
        status: 'failed',
        summary: `Mailbox sync failed for ${mailbox.label}`,
        errorMessage: error instanceof Error ? error.message.slice(0, 500) : 'Unknown mailbox error',
        startedAt: new Date(),
        finishedAt: new Date(),
      });
    }
  }
}

export async function syncMailboxJob(input: { mailboxId: string; workspaceId: string }) {
  const [mailbox] = await db
    .select()
    .from(mailboxes)
    .where(and(eq(mailboxes.id, input.mailboxId), eq(mailboxes.workspaceId, input.workspaceId), eq(mailboxes.enabled, true)))
    .limit(1);
  if (!mailbox) throw new Error('Mailbox is not available for synchronization.');
  await syncMailbox(mailbox);
}

export async function sendApprovedDraft(input: { emailId: string; workspaceId: string }) {
  const [email] = await db
    .select()
    .from(emails)
    .where(and(eq(emails.id, input.emailId), eq(emails.workspaceId, input.workspaceId)))
    .limit(1);
  if (!email?.draftReply) throw new Error('This email no longer has a reply draft.');

  const [mailbox] = await db
    .select()
    .from(mailboxes)
    .where(and(eq(mailboxes.id, email.mailboxId), eq(mailboxes.workspaceId, input.workspaceId)))
    .limit(1);
  if (!mailbox) throw new Error('The sending mailbox is not available.');

  const transporter = nodemailer.createTransport({
    host: mailbox.smtpHost,
    port: mailbox.smtpPort,
    secure: mailbox.smtpPort === 465,
    auth: { user: mailbox.username, pass: decryptCredential(mailbox.encryptedPassword) },
    tls: { rejectUnauthorized: true },
  });
  await transporter.sendMail({
    from: mailbox.emailAddress,
    to: email.fromAddress,
    subject: email.subject.toLowerCase().startsWith('re:') ? email.subject : `Re: ${email.subject}`,
    text: email.draftReply,
    inReplyTo: email.messageId,
    references: email.messageId,
  });
  await db.update(emails).set({ draftReply: null, triageCategory: 'reply_sent' }).where(eq(emails.id, email.id));
  await db.insert(agentRuns).values({
    id: crypto.randomUUID(),
    workspaceId: input.workspaceId,
    runKind: 'mail_reply',
    status: 'success',
    summary: `Sent approved reply to ${email.fromAddress}`,
    startedAt: new Date(),
    finishedAt: new Date(),
  });
}
