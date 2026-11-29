import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createEventLog } from '../../../server/orchestrator/events.js';
import { createRunStore } from '../../../server/orchestrator/store.js';

function harness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-store-'));
  const logFile = path.join(dir, 'events.ndjson');
  const snapshotFile = path.join(dir, 'runs.json');
  return {
    dir,
    logFile,
    snapshotFile,
    newLog: () => createEventLog(logFile),
    // Simulates a process restart: fresh log handle re-read from disk, fresh store.
    reopen: () => createRunStore({ log: createEventLog(logFile), snapshotFile }),
  };
}

function emit(log, store, { runId, stageId = null, type, data = {} }) {
  const event = log.append({ runId, stageId, type, data });
  store.applyEvent(event);
  return event;
}

describe('createRunStore', () => {
  it('createRun appends run.created and seeds run state', () => {
    const h = harness();
    const log = h.newLog();
    const store = createRunStore({ log, snapshotFile: h.snapshotFile });

    const run = store.createRun({ id: 'r1', request: 'fix the bug' });

    assert.equal(run.id, 'r1');
    assert.equal(run.status, 'queued');
    assert.equal(run.request, 'fix the bug');
    assert.deepEqual(
      log.read().map(event => event.type),
      ['run.created'],
    );
    assert.equal(log.read()[0].runId, 'r1');
    assert.equal(log.read()[0].data.id, 'r1');
  });

  it('createRun generates an id when one is not supplied', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });

    const run = store.createRun({ request: 'x' });

    assert.ok(run.id, 'expected a generated run id');
    assert.equal(store.getRun(run.id).request, 'x');
    assert.equal(store.listRuns().length, 1);
  });

  it('patchRun appends run.updated and merges the patch into existing state', () => {
    const h = harness();
    const log = h.newLog();
    const store = createRunStore({ log, snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x', branch: 'factory/r1/x' });

    const updated = store.patchRun('r1', { status: 'running', stageId: 'triage' });

    assert.equal(updated.status, 'running');
    assert.equal(updated.stageId, 'triage');
    assert.equal(updated.request, 'x');
    assert.equal(updated.branch, 'factory/r1/x');
    assert.deepEqual(
      log.read().map(event => event.type),
      ['run.created', 'run.updated'],
    );
  });

  it('applyEvent reduces stage.started and stage.finished', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1' });

    store.applyEvent({ runId: 'r1', stageId: 'triage', type: 'stage.started', at: 100, data: {} });
    let run = store.getRun('r1');
    assert.equal(run.status, 'running');
    assert.equal(run.stageId, 'triage');
    assert.deepEqual(run.stages.triage, { status: 'running', startedAt: 100, finishedAt: null, output: null });

    store.applyEvent({
      runId: 'r1',
      stageId: 'triage',
      type: 'stage.finished',
      at: 200,
      data: { output: { decision: 'build' } },
    });
    run = store.getRun('r1');
    assert.equal(run.stages.triage.status, 'done');
    assert.equal(run.stages.triage.startedAt, 100);
    assert.equal(run.stages.triage.finishedAt, 200);
    assert.deepEqual(run.outputs.triage, { decision: 'build' });
  });

  it('applyEvent reduces gate.opened and gate.answered', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1' });

    store.applyEvent({ runId: 'r1', stageId: 'spec', type: 'gate.opened', at: 100, data: {} });
    assert.equal(store.getRun('r1').status, 'awaiting_gate');
    assert.deepEqual(store.getRun('r1').gate, { stageId: 'spec', openedAt: 100 });

    store.applyEvent({
      runId: 'r1',
      stageId: 'spec',
      type: 'gate.answered',
      at: 110,
      data: { approved: true, feedback: 'ship it' },
    });
    assert.equal(store.getRun('r1').gate, null);
    assert.deepEqual(store.getRun('r1').gateAnswer, { approved: true, feedback: 'ship it' });
  });

  it('applyEvent reduces run.status and the terminal run events', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });

    store.createRun({ id: 'done' });
    store.applyEvent({ runId: 'done', type: 'run.status', at: 10, data: { status: 'running', stageId: 'implement' } });
    assert.equal(store.getRun('done').status, 'running');
    assert.equal(store.getRun('done').stageId, 'implement');
    store.applyEvent({ runId: 'done', type: 'run.done', at: 20, data: { report: 'PR ready' } });
    assert.equal(store.getRun('done').status, 'done');
    assert.equal(store.getRun('done').report, 'PR ready');
    assert.equal(store.getRun('done').finishedAt, 20);

    store.createRun({ id: 'failed' });
    store.applyEvent({ runId: 'failed', type: 'run.failed', at: 30, data: { error: 'boom' } });
    assert.equal(store.getRun('failed').status, 'failed');
    assert.equal(store.getRun('failed').error, 'boom');

    store.createRun({ id: 'cancelled' });
    store.applyEvent({ runId: 'cancelled', type: 'run.cancelled', at: 40, data: {} });
    assert.equal(store.getRun('cancelled').status, 'cancelled');
    assert.equal(store.getRun('cancelled').finishedAt, 40);
  });

  it('applyEvent ignores unknown types and events without a run id', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x' });
    const before = store.getRun('r1');

    store.applyEvent({ runId: 'r1', type: 'mystery.event', at: 5, data: { status: 'hacked' } });
    store.applyEvent({ type: 'run.done', at: 5, data: {} });
    store.applyEvent(null);

    assert.deepEqual(store.getRun('r1'), before);
    assert.equal(store.listRuns().length, 1);
  });

  it('getRun and listRuns return copies so callers cannot mutate stored state', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x' });

    const run = store.getRun('r1');
    run.status = 'hacked';
    run.stages.injected = true;
    store.listRuns()[0].status = 'also-hacked';

    assert.equal(store.getRun('r1').status, 'queued');
    assert.equal(store.getRun('r1').stages.injected, undefined);
  });

  it('rebuild clears state and replays events from the log in order', () => {
    const h = harness();
    const log = h.newLog();
    const store = createRunStore({ log, snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x' });
    store.patchRun('r1', { status: 'running' });
    const expected = store.listRuns();

    // A state change applied without a matching log event must not survive a rebuild.
    store.applyEvent({ runId: 'r1', type: 'run.status', at: 999, data: { status: 'failed' } });
    assert.equal(store.getRun('r1').status, 'failed');

    store.rebuild();

    assert.deepEqual(store.listRuns(), expected);
    assert.equal(store.getRun('r1').status, 'running');
  });

  it('save writes an atomic snapshot containing lastSeq and all runs', () => {
    const h = harness();
    const log = h.newLog();
    const store = createRunStore({ log, snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x' });
    store.patchRun('r1', { status: 'running' });

    store.save();

    const snapshot = JSON.parse(fs.readFileSync(h.snapshotFile, 'utf8'));
    assert.equal(snapshot.lastSeq, log.lastSeq);
    assert.equal(snapshot.lastSeq, 2);
    assert.equal(snapshot.runs.length, 1);
    assert.equal(snapshot.runs[0].status, 'running');
    assert.deepEqual(
      fs.readdirSync(h.dir).filter(file => file.endsWith('.tmp')),
      [],
    );
  });

  it('loads a valid snapshot instead of replaying the log', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x' });
    store.patchRun('r1', { status: 'done' });
    store.save();

    // This log stub cannot reproduce the state, so the store must have loaded the snapshot.
    const emptyLog = {
      lastSeq: 2,
      read: () => [],
      append: () => {
        throw new Error('store must not append while loading a snapshot');
      },
      subscribe: () => () => {},
    };
    const restored = createRunStore({ log: emptyLog, snapshotFile: h.snapshotFile });

    assert.equal(restored.getRun('r1').status, 'done');
  });

  it('catches a stale snapshot up with newer log events on load', () => {
    const h = harness();
    const log = h.newLog();
    const store = createRunStore({ log, snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x' });
    store.save(); // snapshot records lastSeq 1
    log.append({ runId: 'r1', stageId: null, type: 'run.updated', data: { status: 'running' } }); // seq 2

    const restored = h.reopen();

    assert.equal(restored.getRun('r1').status, 'running');
  });

  it('ignores a snapshot newer than the log and rebuilds from the log', () => {
    const h = harness();
    const store = createRunStore({ log: h.newLog(), snapshotFile: h.snapshotFile });
    store.createRun({ id: 'r1', request: 'x' });
    store.save();

    const tampered = JSON.parse(fs.readFileSync(h.snapshotFile, 'utf8'));
    tampered.lastSeq = 999;
    tampered.runs[0].status = 'done';
    fs.writeFileSync(h.snapshotFile, JSON.stringify(tampered));

    const restored = h.reopen();

    assert.equal(restored.getRun('r1').status, 'queued');
  });

  it('rebuilds identical state after the snapshot is deleted or truncated', () => {
    const h = harness();
    const log = h.newLog();
    const store = createRunStore({ log, snapshotFile: h.snapshotFile });

    store.createRun({ id: 'r1', request: 'build the thing' });
    emit(log, store, { runId: 'r1', stageId: 'triage', type: 'stage.started' });
    emit(log, store, { runId: 'r1', stageId: 'triage', type: 'stage.finished', data: { output: { decision: 'build' } } });
    emit(log, store, { runId: 'r1', stageId: 'spec', type: 'gate.opened' });
    emit(log, store, { runId: 'r1', stageId: 'spec', type: 'gate.answered', data: { approved: true } });
    emit(log, store, { runId: 'r1', stageId: 'implement', type: 'stage.started' });
    emit(log, store, { runId: 'r1', type: 'run.done', data: { report: 'PR ready' } });
    store.save();

    const before = store.listRuns();

    fs.unlinkSync(h.snapshotFile); // simulated crash: snapshot never made it to disk
    assert.deepEqual(h.reopen().listRuns(), before);

    fs.writeFileSync(h.snapshotFile, '{"lastSeq":'); // simulated torn/truncated write
    assert.deepEqual(h.reopen().listRuns(), before);
  });
});
