import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { eq } from 'drizzle-orm';
import { isIP } from 'node:net';
import { db } from '../db';
import { mailboxes } from '../db/schema';
import { decryptSecret } from './crypto';

export type MailboxConnectionSettings = {
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  username: string;
  password: string;
};

export type MailboxReplyDraft = {
  to: string[];
  subject: string;
  text: string;
};

function validateConnection(settings: MailboxConnectionSettings): void {
  const hostPattern = /^[a-z0-9.-]+$/i;
  if ((!hostPattern.test(settings.imapHost) && !isIP(settings.imapHost)) || (!hostPattern.test(settings.smtpHost) && !isIP(settings.smtpHost))) {
    throw new Error('Mailbox server host is invalid.');
  }
  if (![settings.imapPort, settings.smtpPort].every(port => Number.isInteger(port) && port >= 1 && port <= 65535)) {
    throw new Error('Mailbox server port is invalid.');
  }
  if (!settings.username.trim() || !settings.password) throw new Error('Mailbox username and password are required.');
}

export function createImapClient(settings: MailboxConnectionSettings): ImapFlow {
  validateConnection(settings);
  return new ImapFlow({
    host: settings.imapHost,
    port: settings.imapPort,
    secure: settings.imapSecure,
    auth: { user: settings.username, pass: settings.password },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
}

export function createSmtpTransport(settings: MailboxConnectionSettings) {
  validateConnection(settings);
  return nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    auth: { user: settings.username, pass: settings.password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
}

/** Validate both protocols before an authorized server function stores a mailbox. */
export async function testMailboxConnection(settings: MailboxConnectionSettings): Promise<void> {
  const client = createImapClient(settings);
  let connected = false;
  let lock: Awaited<ReturnType<ImapFlow['getMailboxLock']>> | undefined;
  try {
    await client.connect();
    connected = true;
    lock = await client.getMailboxLock('INBOX');
  } finally {
    lock?.release();
    if (connected) await client.logout().catch(() => undefined);
  }

  const transport = createSmtpTransport(settings);
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
}

/** Send a saved reply only when an authenticated server function explicitly calls this. */
export async function sendMailboxMessage(mailboxId: string, draft: MailboxReplyDraft): Promise<void> {
  const [mailbox] = await db.select().from(mailboxes).where(eq(mailboxes.id, mailboxId)).limit(1);
  if (!mailbox || !mailbox.isActive) throw new Error('Mailbox is unavailable.');

  const recipients = draft.to.map(address => address.trim()).filter(Boolean);
  if (!recipients.length || recipients.some(address => /[\r\n<>]/.test(address))) {
    throw new Error('Reply recipients are invalid.');
  }
  const subject = draft.subject.replace(/[\r\n]/g, ' ').trim().slice(0, 250);
  if (!subject || !draft.text.trim()) throw new Error('A reply subject and body are required.');

  const settings: MailboxConnectionSettings = {
    imapHost: mailbox.imapHost,
    imapPort: mailbox.imapPort,
    imapSecure: mailbox.imapSecure,
    smtpHost: mailbox.smtpHost,
    smtpPort: mailbox.smtpPort,
    smtpSecure: mailbox.smtpSecure,
    username: mailbox.username,
    password: decryptSecret(mailbox.encryptedPassword),
  };
  const transport = createSmtpTransport(settings);
  try {
    await transport.sendMail({
      from: mailbox.emailAddress,
      to: recipients,
      subject,
      text: draft.text.slice(0, 20_000),
    });
  } finally {
    transport.close();
  }
}
