import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadFactoryConfig } from '../../server/config/validate.js';
import { createFactory } from '../../server/orchestrator/index.js';
import { createAuth } from '../../server/api/auth.js';
import { createApp } from '../../server/api/app.js';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const config = loadFactoryConfig(path.join(repo, 'factory'));
const token = 'test-token';

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-api-'));
  const factory = createFactory({
    config,
    stateDir: dir,
    runner: {
      async run() {
        return { output: {}, exitCode: 0, durationMs: 1 };
      },
    },
    worktree: {
      async addWorktree(args) {
        return { path: path.join(dir, 'wt'), branch: `factory/${args.runId}/api` };
      },
      async removeWorktree() {},
    },
  });
  const app = createApp({ factory, config, auth: createAuth({ token }) });
  return { app, factory, dir };
}

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

describe('runs API', () => {
  it('serves health without auth but protects blueprint and mutations', async () => {
    const { app } = setup();
    const { base, close } = await listen(app);
    try {
      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);

      const denied = await fetch(`${base}/api/blueprint`);
      assert.equal(denied.status, 401);
      assert.equal((await denied.json()).error.code, 'unauthorized');

      const allowed = await fetch(`${base}/api/blueprint`, {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(allowed.status, 200);
      assert.deepEqual((await allowed.json()).start, 'triage');
    } finally {
      await close();
    }
  });

  it('starts, lists, cancels and rejects an unauthenticated run', async () => {
    const { app, factory } = setup();
    const { base, close } = await listen(app);
    try {
      const denied = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ request: 'Add YAML support' }),
      });
      assert.equal(denied.status, 401);
      assert.deepEqual(factory.listRuns(), []);

      const created = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ request: 'Add YAML support' }),
      });
      assert.equal(created.status, 201);
      const run = await created.json();
      const listed = await fetch(`${base}/api/runs`, {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal((await listed.json()).length, 1);

      const cancelled = await fetch(`${base}/api/runs/${run.id}/cancel`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(cancelled.status, 200);
      assert.equal((await cancelled.json()).status, 'cancelled');
    } finally {
      await close();
    }
  });
});
