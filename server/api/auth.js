import { createHmac, timingSafeEqual } from 'node:crypto';

/** Constant-time string comparison; length differences are reported as a mismatch. */
export function safeEqual(left, right) {
  const a = Buffer.from(typeof left === 'string' ? left : String(left ?? ''));
  const b = Buffer.from(typeof right === 'string' ? right : String(right ?? ''));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Reads one named cookie from a Cookie header, decoding its percent-encoded value safely. */
export function readCookie(header, name) {
  if (typeof header !== 'string' || typeof name !== 'string' || !name) return null;
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');
    if (separator === -1 || pair.slice(0, separator).trim() !== name) continue;
    const raw = pair.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/** Bearer token for the local API and HMAC signatures for webhook sources. */
export function createAuth({ token, webhookSecrets = {} } = {}) {
  function sign(source, payload) {
    const secret = webhookSecrets[source];
    if (typeof secret !== 'string' || !secret) return null;
    return `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
  }

  function verifyHmac(source, payload, signature) {
    const expected = sign(source, payload);
    if (!expected || typeof signature !== 'string') return false;
    return safeEqual(expected, signature);
  }

  function requireToken(req, res, next) {
    const header = req.headers?.authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
    const provided = bearer ?? readCookie(req.headers?.cookie, 'factory_token');
    if (!token || !provided || !safeEqual(provided, token)) {
      return res.status(401).json({ error: { code: 'unauthorized', message: 'invalid or missing token' } });
    }
    return next();
  }

  return { sign, verifyHmac, requireToken };
}
