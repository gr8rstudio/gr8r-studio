import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptionKey(): Buffer {
  const configured = process.env.CREDENTIAL_ENCRYPTION_KEY?.trim();
  if (!configured || configured.startsWith('change-me')) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY must be configured with a random 32-byte key.');
  }

  let key: Buffer;
  if (/^[a-f\d]{64}$/i.test(configured)) {
    key = Buffer.from(configured, 'hex');
  } else if (/^[A-Za-z0-9+/]+={0,2}$/.test(configured)) {
    key = Buffer.from(configured, 'base64');
    if (key.toString('base64').replace(/=+$/, '') !== configured.replace(/=+$/, '')) {
      key = Buffer.alloc(0);
    }
    if (key.byteLength !== 32) key = Buffer.from(configured, 'utf8');
  } else {
    key = Buffer.from(configured, 'utf8');
  }

  if (key.byteLength !== 32) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes (base64, hex, or raw UTF-8).');
  }
  return key;
}

function encode(value: Buffer): string {
  return value.toString('base64url');
}

function decode(value: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid mailbox credential ciphertext.');
  return Buffer.from(value, 'base64url');
}

/** Encrypt a mailbox credential as `version.iv.tag.ciphertext`. */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) throw new Error('A mailbox credential cannot be empty.');
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv, { authTagLength: TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [VERSION, encode(iv), encode(cipher.getAuthTag()), encode(ciphertext)].join('.');
}

/** Decrypt only credentials written with an explicitly supported format version. */
export function decryptSecret(encoded: string): string {
  const [version, ivText, tagText, ciphertextText, extra] = encoded.split('.');
  if (version !== VERSION || !ivText || !tagText || ciphertextText === undefined || extra !== undefined) {
    throw new Error('Unsupported mailbox credential ciphertext.');
  }

  const iv = decode(ivText);
  const tag = decode(tagText);
  const ciphertext = decode(ciphertextText);
  if (iv.byteLength !== IV_BYTES || tag.byteLength !== TAG_BYTES) {
    throw new Error('Invalid mailbox credential ciphertext.');
  }

  try {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv, { authTagLength: TAG_BYTES });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Mailbox credential could not be decrypted with the configured key.');
  }
}
