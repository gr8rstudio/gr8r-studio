import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { buildServer } from '../../server/api/index.js';
import { createAuth } from '../../server/api/auth.js';

const token = 'server-token';
const hookToken = 'hook-token';
const hookSecret = 'hook-secret';
const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };

function setup() {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-server-'));
  const responses = [
    { goal: 'change', issue: 'none', complexity: 'S', specNeeded: false },
    { pr: 'draft PR' },
    { risk: 'low' },
    { report: 'ready for review' },
  ];
  const runner = {
    async run() {
      return { output: responses.shift() ?? {}, exitCode: 0, durationMs: 1 };
    },
  };
  return buildServer({
    stateDir,
    token,
    runner,
    webhookSecrets: { token: hookToken, monitor: hookSecret },
  });
}

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

describe('assembled factory server', () => {
  it('serves health, runs a request, replays events and accepts a signed webhook', async () => {
    const { app, log } = await setup();
    const { base, close } = await listen(app);
    try {
      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);

      const created = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ request: 'Add YAML support' }),
      });
      assert.equal(created.status, 201);
      const run = await created.json();

      let waited = 0;
      while (run.status !== 'done' && waited++ < 100) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      const current = await fetch(`${base}/api/runs/${run.id}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal((await current.json()).status, 'done');

      const lastSeq = log.lastSeq;
      const replay = await fetch(`${base}/api/events`, {
        headers: { authorization: `Bearer ${token}`, 'last-event-id': String(lastSeq - 2) },
      });
      assert.equal(replay.headers.get('content-type'), 'text/event-stream');
      const reader = replay.body.getReader();
      const chunk = await reader.read();
      const text = new TextDecoder().decode(chunk.value);
      assert.match(text, /^id: /);
      await reader.cancel();

      const payload = JSON.stringify({ type: 'issue.created', text: 'ALERT DATA' });
      const signature = createAuth({ token, webhookSecrets: { monitor: hookSecret } }).sign('monitor', payload);
      const hookHeaders = {
        'content-type': 'application/json',
        'x-webhook-token': hookToken,
        'x-hub-signature-256': signature,
        'webhook-id': 'delivery-1',
      };
      const first = await fetch(`${base}/api/webhooks/monitor`, {
        method: 'POST',
        headers: hookHeaders,
        body: payload,
      });
      assert.equal(first.status, 201);
      const duplicate = await fetch(`${base}/api/webhooks/monitor`, {
        method: 'POST',
        headers: hookHeaders,
        body: payload,
      });
      assert.equal(duplicate.status, 200);
      assert.equal((await duplicate.json()).ignored, true);

      const stored = JSON.stringify(log.read());
      assert.ok(!stored.includes(hookToken));
      assert.ok(!stored.includes(hookSecret));
    } finally {
      await close();
    }
  });
});
