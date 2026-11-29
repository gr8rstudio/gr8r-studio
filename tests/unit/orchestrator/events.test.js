import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createEventLog } from '../../../server/orchestrator/events.js';

function tempLog() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-events-'));
  return path.join(dir, 'events.ndjson');
}

describe('createEventLog', () => {
  it('appends events with monotonic sequence numbers', () => {
    const log = createEventLog(tempLog());
    const first = log.append({ runId: 'r1', stageId: 'triage', type: 'stage.started', data: {} });
    const second = log.append({ runId: 'r1', stageId: 'triage', type: 'stage.finished', data: {} });
    assert.equal(first.seq, 1);
    assert.equal(second.seq, 2);
    assert.equal(first.schemaVersion, 1);
    assert.ok(first.at <= second.at);
    assert.equal(log.read().length, 2);
  });

  it('continues sequence numbers after reopening the same file', () => {
    const file = tempLog();
    const first = createEventLog(file);
    first.append({ runId: 'r1', stageId: 'triage', type: 'stage.started', data: {} });
    const second = createEventLog(file);
    const event = second.append({ runId: 'r2', stageId: 'spec', type: 'gate.opened', data: {} });
    assert.equal(event.seq, 2);
    assert.equal(second.read()[1].runId, 'r2');
  });

  it('notifies subscribers and stops after unsubscribe', () => {
    const log = createEventLog(tempLog());
    const seen = [];
    const unsubscribe = log.subscribe(event => seen.push(event.seq));
    log.append({ runId: 'r1', stageId: 'triage', type: 'stage.started', data: {} });
    unsubscribe();
    log.append({ runId: 'r1', stageId: 'triage', type: 'stage.finished', data: {} });
    assert.deepEqual(seen, [1]);
  });

  it('skips malformed lines when replaying the log', () => {
    const file = tempLog();
    fs.writeFileSync(file, 'not json\n{"schemaVersion":1,"seq":1,"at":1,"type":"kept","data":{}}\n');
    const log = createEventLog(file);
    assert.equal(log.read().length, 1);
    assert.equal(log.append({ runId: 'r1', stageId: null, type: 'next', data: {} }).seq, 2);
  });

  it('preserves run and stage ids on every event', () => {
    const log = createEventLog(tempLog());
    const event = log.append({ runId: 'run-9', stageId: 'implement', type: 'stage.started', data: { model: 'fake' } });
    assert.equal(event.runId, 'run-9');
    assert.equal(event.stageId, 'implement');
    assert.deepEqual(event.data, { model: 'fake' });
  });
});
