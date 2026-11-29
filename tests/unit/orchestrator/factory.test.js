import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadFactoryConfig } from '../../../server/config/validate.js';
import { createFactory } from '../../../server/orchestrator/index.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const config = loadFactoryConfig(path.join(repo, 'factory'));

function setup(responses, { worktree, runner: runnerOverride } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-facade-'));
  const operations = [];
  const ops = worktree || {
    async addWorktree(args) {
      operations.push(['add', args]);
      return { path: path.join(dir, 'worktree'), branch: `factory/${args.runId}/request` };
    },
    async removeWorktree(args) {
      operations.push(['remove', args]);
    },
  };
  const runner = runnerOverride || {
    async run() {
      const output = responses.shift() ?? {};
      return { text: JSON.stringify(output), output, exitCode: 0, durationMs: 1 };
    },
  };
  const factory = createFactory({ config, stateDir: dir, runner, worktree: ops, concurrency: 2 });
  return { factory, operations, dir };
}

const direct = [{ goal: 'change', issue: 'none', complexity: 'S', specNeeded: false }, { pr: 'draft PR' }, { risk: 'low' }, { report: 'draft PR opened' }];

describe('createFactory', () => {
  it('drives a direct run to done and removes the worktree', async () => {
    const { factory, operations } = setup([...direct]);
    await factory.startRun({ id: 'r1', request: 'Add YAML support' });
    await factory.waitUntilIdle();
    assert.equal(factory.getRun('r1').status, 'done');
    assert.equal(operations[0][0], 'add');
    assert.equal(operations.at(-1)[0], 'remove');
    assert.equal(factory.getRun('r1').report, 'draft PR opened');
  });

  it('opens a gate, frees the slot, and resumes after approval', async () => {
    const { factory } = setup([
      { goal: 'change', issue: 'none', complexity: 'M', specNeeded: true },
      { approved: false },
      { approved: true },
      { pr: 'draft PR' },
      { risk: 'low' },
      { report: 'approved PR' },
    ]);
    await factory.startRun({ id: 'r2', request: 'Expand folders' });
    await factory.waitUntilIdle();
    const gated = factory.getRun('r2');
    assert.equal(gated.status, 'awaiting_gate');
    assert.deepEqual(factory.running(), []);

    factory.answerGate('r2', { approved: false, feedback: 'Move the toggle to View' });
    await factory.waitUntilIdle();
    assert.equal(factory.getRun('r2').status, 'awaiting_gate');

    factory.answerGate('r2', { approved: true });
    await factory.waitUntilIdle();
    assert.equal(factory.getRun('r2').status, 'done');
    assert.equal(factory.getRun('r2').report, 'approved PR');
  });

  it('cancels a run and removes its worktree', async () => {
    const removed = [];
    const { factory } = setup([], {
      worktree: {
        addWorktree: async args => ({ path: `/tmp/${args.runId}`, branch: `factory/${args.runId}/x` }),
        removeWorktree: async args => removed.push(args),
      },
    });
    const hanging = { run: () => new Promise(() => {}) };
    await factory.startRun({ id: 'r3', request: 'Never finishes', runner: hanging });
    await factory.cancel('r3');
    assert.equal(factory.getRun('r3').status, 'cancelled');
    assert.equal(removed.length, 1);
    assert.deepEqual(factory.running(), []);
  });

  it('keeps a cancelled run cancelled when the runner rejects on abort', async () => {
    const controller = new AbortController();
    const runner = {
      run: ({ signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('agent process aborted')));
        }),
    };
    const { factory } = setup([], { runner });
    await factory.startRun({ id: 'r5', request: 'Abort me' });
    await factory.cancel('r5');
    assert.equal(factory.getRun('r5').status, 'cancelled');
  });

  it('never constructs merge, push or deploy operations', async () => {
    const { factory, operations } = setup([...direct]);
    await factory.startRun({ id: 'r4', request: 'Add YAML support' });
    const kinds = operations.map(op => op[0]);
    assert.deepEqual(
      kinds.filter(kind => !['add', 'remove'].includes(kind)),
      [],
    );
    assert.equal(typeof factory.merge, 'undefined');
    assert.equal(typeof factory.deploy, 'undefined');
  });
});
