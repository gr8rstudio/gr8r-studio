import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import * as authModule from '../../../server/api/auth.js';

const { createAuth, readCookie } = authModule;
const TOKEN = 'factory/tok+1=2';
const auth = createAuth({ token: TOKEN });
const UNAUTHORIZED = { error: { code: 'unauthorized', message: 'invalid or missing token' } };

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

function attempt(headers) {
  const res = response();
  let next = false;
  auth.requireToken({ headers }, res, () => (next = true));
  return { res, next };
}

function assertUnauthorized(res) {
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, UNAUTHORIZED);
  assert.ok(!JSON.stringify(res.body).includes(TOKEN), 'the response must not echo the secret');
}

describe('readCookie', () => {
  it('reads the named cookie from a multi-cookie header', () => {
    assert.equal(readCookie('theme=dark; factory_token=local-token; other=1', 'factory_token'), 'local-token');
  });

  it('decodes URL-encoded characters in the value', () => {
    assert.equal(readCookie(`factory_token=${encodeURIComponent(TOKEN)}`, 'factory_token'), TOKEN);
  });

  it('ignores similarly named cookies and a missing header', () => {
    assert.equal(readCookie('my_factory_token=wrong; other=1', 'factory_token'), null);
    assert.equal(readCookie(undefined, 'factory_token'), null);
    assert.equal(readCookie('', 'factory_token'), null);
  });

  it('does not throw on a malformed percent escape', () => {
    assert.doesNotThrow(() => readCookie('factory_token=%ZZ', 'factory_token'));
  });
});

describe('requireToken cookie fallback', () => {
  it('accepts a valid factory_token cookie when no authorization header is present', () => {
    const { res, next } = attempt({ cookie: `factory_token=${encodeURIComponent(TOKEN)}` });
    assert.equal(next, true);
    assert.equal(res.statusCode, 200);
  });

  it('accepts an encoded cookie alongside unrelated cookies', () => {
    const { next } = attempt({ cookie: `theme=dark; factory_token=${encodeURIComponent(TOKEN)}; n=1` });
    assert.equal(next, true);
  });

  it('rejects an invalid cookie with the standard 401 error shape', () => {
    const { res, next } = attempt({ cookie: 'factory_token=wrong' });
    assert.equal(next, false);
    assertUnauthorized(res);
  });

  it('rejects when no token is present at all', () => {
    const { res, next } = attempt({});
    assert.equal(next, false);
    assertUnauthorized(res);
  });

  it('prefers a valid Bearer header over an invalid cookie', () => {
    const { res, next } = attempt({ authorization: `Bearer ${TOKEN}`, cookie: 'factory_token=wrong' });
    assert.equal(next, true);
    assert.equal(res.statusCode, 200);
  });

  it('does not fall back to a valid cookie when the Bearer header is wrong', () => {
    const { res, next } = attempt({
      authorization: 'Bearer wrong',
      cookie: `factory_token=${encodeURIComponent(TOKEN)}`,
    });
    assert.equal(next, false);
    assertUnauthorized(res);
  });

  it('rejects a malformed encoded cookie with 401 instead of throwing', () => {
    const { res, next } = attempt({ cookie: 'factory_token=%ZZ' });
    assert.equal(next, false);
    assertUnauthorized(res);
  });
});
