import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadFactoryConfig } from '../../../server/config/validate.js';
import { createEventLog } from '../../../server/orchestrator/events.js';
import { createRunStore } from '../../../server/orchestrator/store.js';
import { createEngine } from '../../../server/orchestrator/engine.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));

function setup(responses, { cwd = repo } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-engine-'));
  const log = createEventLog(path.join(dir, 'events.ndjson'));
  const store = createRunStore({ log, snapshotFile: path.join(dir, 'runs.json') });
  const run = store.createRun({ id: 'run-1', request: 'Add YAML support', worktree: { path: cwd } });
  const runner = {
    async run() {
      const output = responses.shift();
      return {
        text: `\`\`\`json\n${JSON.stringify(output)}\n\`\`\``,
        output,
        events: [],
        usage: { inputTokens: 1, outputTokens: 1, cachedInputTokens: 0, costUsd: null },
        sessionId: null,
        exitCode: 0,
        durationMs: 1,
      };
    },
  };
  const engine = createEngine({ config: loadFactoryConfig(path.join(repo, 'factory')), store, log, runner });
  return { engine, log, store, run };
}

describe('createEngine', () => {
  it('builds a prompt with the request and prior structured outputs', () => {
    const { engine, run } = setup([{ goal: 'change', issue: 'none', complexity: 'S', specNeeded: false }, {}]);
    const prompt = engine.buildPrompt('implement', { ...run, outputs: { triage: { goal: 'change' } } });
    assert.match(prompt, /Add YAML support/);
    assert.match(prompt, /"goal": "change"/);
    assert.match(prompt, /Implement/);
  });

  it('executes triage and records the stage events', async () => {
    const { engine, log } = setup([{ goal: 'change', issue: 'none', complexity: 'S', specNeeded: false }]);
    const outcome = await engine.executeStage('run-1', 'triage');
    assert.equal(outcome.next, 'implement');
    assert.equal(outcome.status, 'running');
    const events = log.read().filter(event => event.type.startsWith('stage.'));
    assert.deepEqual(
      events.map(event => event.type),
      ['stage.started', 'stage.finished'],
    );
    assert.equal(events[1].data.output.specNeeded, false);
  });

  it('opens a gate when the spec stage finishes', async () => {
    const { engine, log } = setup([{ approved: false }]);
    const outcome = await engine.executeStage('run-1', 'spec');
    assert.equal(outcome.status, 'awaiting_gate');
    assert.equal(outcome.gate.status, 'awaiting_answer');
    assert.ok(log.read().some(event => event.type === 'gate.opened'));
  });

  it('ends the run at handoff', async () => {
    const { engine, log } = setup([{ report: 'draft PR opened' }]);
    const outcome = await engine.executeStage('run-1', 'handoff');
    assert.equal(outcome.status, 'done');
    assert.equal(outcome.next, 'end');
    const done = log.read().find(event => event.type === 'run.done');
    assert.equal(done.data.report, 'draft PR opened');
  });

  it('rejects invalid structured output and records the failure', async () => {
    const { engine, log } = setup([{ goal: 'change', issue: 'none', complexity: 'S', specNeeded: 'yes' }]);
    await assert.rejects(engine.executeStage('run-1', 'triage'), /specNeeded/);
    assert.ok(log.read().some(event => event.type === 'run.failed'));
  });
});
