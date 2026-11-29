import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadFactoryConfig } from '../../server/config/validate.js';
import { createFactory } from '../../server/orchestrator/index.js';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const config = loadFactoryConfig(path.join(repo, 'factory'));

describe('full factory loop', () => {
  it('drives triage through the spec gate to a handed-off PR', async () => {
    const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-loop-'));
    const operations = [];
    const responses = [
      { goal: 'change', issue: 'none', complexity: 'M', specNeeded: true },
      { approved: false },
      { approved: true },
      { pr: 'draft PR' },
      { risk: 'low' },
      { report: 'draft PR ready for review' },
    ];
    const runner = {
      async run() {
        return { output: responses.shift() ?? {}, text: '', exitCode: 0, durationMs: 1 };
      },
    };
    const factory = createFactory({
      config,
      stateDir,
      runner,
      worktree: {
        async addWorktree(args) {
          operations.push('add');
          return { path: path.join(stateDir, 'worktree'), branch: `factory/${args.runId}/run` };
        },
        async removeWorktree() {
          operations.push('remove');
        },
      },
    });

    const events = [];
    factory.subscribe(event => events.push(event.type));

    await factory.startRun({ id: 'loop-1', request: 'Expand or collapse folders' });
    await factory.waitUntilIdle();
    assert.equal(factory.getRun('loop-1').status, 'awaiting_gate');

    factory.answerGate('loop-1', { approved: false, feedback: 'Use the View menu' });
    await factory.waitUntilIdle();
    assert.equal(factory.getRun('loop-1').status, 'awaiting_gate');

    factory.answerGate('loop-1', { approved: true });
    await factory.waitUntilIdle();

    const run = factory.getRun('loop-1');
    assert.equal(run.status, 'done');
    assert.equal(run.report, 'draft PR ready for review');
    assert.deepEqual(operations, ['add', 'remove']);

    const types = events.map(type => type.replace(/\.\d+$/, ''));
    assert.deepEqual(types, [
      'run.created',
      'run.updated',
      'stage.started',
      'stage.finished',
      'stage.started',
      'stage.finished',
      'gate.opened',
      'gate.answered',
      'stage.started',
      'stage.finished',
      'gate.opened',
      'gate.answered',
      'stage.started',
      'stage.finished',
      'stage.started',
      'stage.finished',
      'stage.started',
      'stage.finished',
      'run.done',
    ]);
    assert.ok(!types.some(type => /merge|push|deploy/.test(type)));
    factory.save();
    assert.ok(fs.existsSync(path.join(stateDir, 'runs.json')));
  });
});
