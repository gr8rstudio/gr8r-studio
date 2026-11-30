import { createServerFn } from '@tanstack/react-start';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createMailboxSchema, recordIdSchema, updateMailboxSchema, workspaceIdSchema } from '../contracts/core';
import { mailboxes } from '../db/schema';
import { requireWorkspaceAccess, requireWorkspaceAdmin } from './authorization.server';
import { encryptMailboxCredential } from './credentials.server';
import { getDb } from './db.server';

const mailboxPublicColumns = {
  id: mailboxes.id,
  workspaceId: mailboxes.workspaceId,
  name: mailboxes.name,
  emailAddress: mailboxes.emailAddress,
  username: mailboxes.username,
  imapHost: mailboxes.imapHost,
  imapPort: mailboxes.imapPort,
  imapSecure: mailboxes.imapSecure,
  smtpHost: mailboxes.smtpHost,
  smtpPort: mailboxes.smtpPort,
  smtpSecure: mailboxes.smtpSecure,
  pollingIntervalMinutes: mailboxes.pollingIntervalMinutes,
  autoTriage: mailboxes.autoTriage,
  isActive: mailboxes.isActive,
  lastSyncedAt: mailboxes.lastSyncedAt,
  lastErrorSummary: mailboxes.lastErrorSummary,
  createdAt: mailboxes.createdAt,
  updatedAt: mailboxes.updatedAt,
};

export const listMailboxes = createServerFn({ method: 'GET' })
  .validator(workspaceIdSchema)
  .handler(async ({ data: workspaceId }) => {
    const access = await requireWorkspaceAccess(workspaceId);
    requireWorkspaceAdmin(access);
    return getDb().select(mailboxPublicColumns).from(mailboxes).where(eq(mailboxes.workspaceId, workspaceId)).orderBy(mailboxes.emailAddress);
  });

export const getMailbox = createServerFn({ method: 'GET' })
  .validator(z.object({ workspaceId: workspaceIdSchema, mailboxId: recordIdSchema }))
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceAdmin(access);
    const [mailbox] = await getDb()
      .select(mailboxPublicColumns)
      .from(mailboxes)
      .where(and(eq(mailboxes.workspaceId, data.workspaceId), eq(mailboxes.id, data.mailboxId)))
      .limit(1);
    return mailbox ?? null;
  });

export const createMailbox = createServerFn({ method: 'POST' })
  .validator(createMailboxSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceAdmin(access);
    const emailAddress = data.emailAddress.toLowerCase();
    const credential = encryptMailboxCredential(data.credential, data.workspaceId, emailAddress);
    const [mailbox] = await getDb()
      .insert(mailboxes)
      .values({
        workspaceId: data.workspaceId,
        name: data.name,
        emailAddress,
        username: data.username,
        imapHost: data.imapHost,
        imapPort: data.imapPort,
        imapSecure: data.imapSecure,
        smtpHost: data.smtpHost,
        smtpPort: data.smtpPort,
        smtpSecure: data.smtpSecure,
        encryptedCredential: credential.ciphertext,
        credentialIv: credential.iv,
        credentialAuthTag: credential.authTag,
        pollingIntervalMinutes: data.pollingIntervalMinutes,
        autoTriage: data.autoTriage,
        isActive: data.isActive,
        createdByUserId: access.userId,
      })
      .returning(mailboxPublicColumns);
    return mailbox;
  });

export const updateMailbox = createServerFn({ method: 'POST' })
  .validator(updateMailboxSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceAdmin(access);
    const [existing] = await getDb()
      .select({ id: mailboxes.id, emailAddress: mailboxes.emailAddress })
      .from(mailboxes)
      .where(and(eq(mailboxes.workspaceId, data.workspaceId), eq(mailboxes.id, data.mailboxId)))
      .limit(1);
    if (!existing) throw new Error('Mailbox not found.');

    const emailAddress = data.emailAddress?.toLowerCase();
    if (emailAddress && emailAddress !== existing.emailAddress && !data.credential) {
      throw new Error('Changing the mailbox address requires its credential to be saved again.');
    }

    const { workspaceId, mailboxId, credential: rawCredential, ...fields } = data;
    const changes = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<typeof mailboxes.$inferInsert>;
    if (emailAddress) changes.emailAddress = emailAddress;
    if (rawCredential) {
      const encrypted = encryptMailboxCredential(rawCredential, workspaceId, emailAddress ?? existing.emailAddress);
      changes.encryptedCredential = encrypted.ciphertext;
      changes.credentialIv = encrypted.iv;
      changes.credentialAuthTag = encrypted.authTag;
    }
    changes.updatedAt = new Date();

    const [mailbox] = await getDb()
      .update(mailboxes)
      .set(changes)
      .where(and(eq(mailboxes.workspaceId, workspaceId), eq(mailboxes.id, mailboxId)))
      .returning(mailboxPublicColumns);
    return mailbox ?? null;
  });
