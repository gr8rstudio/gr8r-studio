import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createAuth, safeEqual } from '../../../server/api/auth.js';

function response() {
  const res = { statusCode: 200, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  return res;
}

describe('safeEqual', () => {
  it('compares equal and different values without throwing', () => {
    assert.equal(safeEqual('secret', 'secret'), true);
    assert.equal(safeEqual('secret', 'secreX'), false);
    assert.equal(safeEqual('a', 'longer'), false);
  });
});

describe('createAuth', () => {
  const auth = createAuth({ token: 'local-token', webhookSecrets: { monitor: 'webhook-secret' } });

  it('accepts a valid bearer token', () => {
    const res = response();
    let next = false;
    auth.requireToken({ headers: { authorization: 'Bearer local-token' } }, res, () => (next = true));
    assert.equal(next, true);
    assert.equal(res.statusCode, 200);
  });

  it('rejects a missing or wrong token with the standard error shape', () => {
    for (const headers of [{}, { authorization: 'Bearer wrong' }]) {
      const res = response();
      let next = false;
      auth.requireToken({ headers }, res, () => (next = true));
      assert.equal(next, false);
      assert.equal(res.statusCode, 401);
      assert.deepEqual(res.body, {
        error: { code: 'unauthorized', message: 'invalid or missing token' },
      });
      assert.ok(!JSON.stringify(res.body).includes('local-token'));
    }
  });

  it('verifies a correctly signed webhook payload', () => {
    const payload = '{"type":"issue.created"}';
    const signature = auth.sign('monitor', payload);
    assert.equal(auth.verifyHmac('monitor', payload, signature), true);
  });

  it('rejects tampered payloads and unknown sources', () => {
    const signature = auth.sign('monitor', '{"type":"issue.created"}');
    assert.equal(auth.verifyHmac('monitor', '{"type":"issue.regressed"}', signature), false);
    assert.equal(auth.verifyHmac('unknown', '{}', signature), false);
  });

  it('rejects a malformed signature without throwing', () => {
    assert.equal(auth.verifyHmac('monitor', '{}', 'garbage'), false);
  });
});
