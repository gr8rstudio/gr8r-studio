import { createCipheriv, randomBytes } from 'node:crypto';
import { requireEnv } from './env.server';

export type EncryptedCredential = {
  ciphertext: string;
  iv: string;
  authTag: string;
};

export function encryptMailboxCredential(credential: string, workspaceId: string, emailAddress: string): EncryptedCredential {
  const key = Buffer.from(requireEnv('CREDENTIAL_ENCRYPTION_KEY'), 'base64');
  if (key.length !== 32) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY must decode from base64 to exactly 32 bytes.');
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`zyt-mailbox:v1:${workspaceId}:${emailAddress.toLowerCase()}`));
  const ciphertext = Buffer.concat([cipher.update(credential, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
  };
}
