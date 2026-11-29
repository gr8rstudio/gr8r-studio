import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { initialFactoryState, applyFactoryEvent, gatedRuns, filterRuns, cycleTime, mapApiError, applySnapshot } from '../../../src/core/factory-state.js';

/** Build a well-formed server event; only the fields a test cares about are overridden. */
function makeEvent(seq, overrides = {}) {
  return { seq, at: seq * 10, runId: 'r1', stageId: null, type: 'mystery.event', data: {}, ...overrides };
}

/** Apply a list of events in sequence. */
function reduceAll(events, state = initialFactoryState()) {
  return events.reduce((current, event) => applyFactoryEvent(current, event), state);
}

describe('initialFactoryState', () => {
  it('returns the documented disconnected, empty state', () => {
    assert.deepEqual(initialFactoryState(), {
      status: 'disconnected',
      error: null,
      blueprint: null,
      runs: {},
      events: [],
      lastSeq: 0,
    });
  });

  it('returns a fresh object on each call', () => {
    const first = initialFactoryState();
    first.runs.r1 = { status: 'done' };
    first.events.push(makeEvent(1));

    assert.deepEqual(initialFactoryState().runs, {});
    assert.deepEqual(initialFactoryState().events, []);
  });
});

describe('applyFactoryEvent — seq validation, dedupe and cap', () => {
  it('ignores events whose seq is not a positive integer', () => {
    const state = initialFactoryState();
    const invalid = [makeEvent(0), makeEvent(-1), makeEvent(1.5), makeEvent('2'), makeEvent(undefined), makeEvent(null)];

    for (const event of invalid) {
      assert.deepEqual(applyFactoryEvent(state, event), state, `seq ${String(event.seq)} must be ignored`);
    }
  });

  it('rejecting a bad seq does not advance lastSeq, so a later valid seq is accepted', () => {
    const state = reduceAll([makeEvent(0), makeEvent('1'), makeEvent(1)]);

    assert.equal(state.lastSeq, 1);
    assert.equal(state.events.length, 1);
  });

  it('ignores duplicate and out-of-order seq values', () => {
    const state = reduceAll([
      makeEvent(1, { type: 'run.created', data: { request: 'first' } }),
      makeEvent(3, { type: 'run.updated', data: { request: 'second' } }),
      makeEvent(3, { type: 'run.updated', data: { request: 'duplicate' } }),
      makeEvent(2, { type: 'run.updated', data: { request: 'stale' } }),
    ]);

    assert.equal(state.lastSeq, 3);
    assert.deepEqual(
      state.events.map(event => event.seq),
      [1, 3],
    );
    assert.equal(state.runs.r1.request, 'second');
  });

  it('caps the event log at 500 by dropping the oldest while lastSeq keeps increasing', () => {
    const events = Array.from({ length: 505 }, (_, index) => makeEvent(index + 1));
    const state = reduceAll(events);

    assert.equal(state.events.length, 500);
    assert.equal(state.events[0].seq, 6);
    assert.equal(state.events[499].seq, 505);
    assert.equal(state.lastSeq, 505);
  });

  it('does not mutate the input state', () => {
    const state = initialFactoryState();
    const snapshot = structuredClone(state);

    reduceAll([makeEvent(1, { type: 'run.created' }), makeEvent(2, { type: 'gate.opened', stageId: 'spec' })], state);

    assert.deepEqual(state, snapshot);
  });
});

describe('applyFactoryEvent — run mutations', () => {
  it('reduces run.created into a queued run keyed by runId', () => {
    const state = reduceAll([makeEvent(1, { type: 'run.created', data: { id: 'spoofed', request: 'fix the bug' } })]);

    assert.deepEqual(state.runs.r1, {
      id: 'r1',
      request: 'fix the bug',
      status: 'queued',
      stageId: null,
      stages: {},
      outputs: {},
      gate: null,
      gateAnswer: null,
      error: null,
      createdAt: 10,
      updatedAt: 10,
      finishedAt: null,
      report: null,
    });
  });

  it('reduces run.updated by merging data without changing the run id', () => {
    const state = reduceAll([
      makeEvent(1, { type: 'run.created', data: { request: 'x', branch: 'factory/r1/x' } }),
      makeEvent(2, { type: 'run.updated', data: { status: 'running', stageId: 'triage', id: 'spoofed' } }),
    ]);

    assert.equal(state.runs.r1.id, 'r1');
    assert.equal(state.runs.r1.status, 'running');
    assert.equal(state.runs.r1.stageId, 'triage');
    assert.equal(state.runs.r1.request, 'x');
    assert.equal(state.runs.r1.branch, 'factory/r1/x');
    assert.equal(state.runs.r1.updatedAt, 20);
  });

  it('reduces run.status', () => {
    const state = reduceAll([makeEvent(1, { type: 'run.created' }), makeEvent(2, { type: 'run.status', data: { status: 'running', stageId: 'implement' } })]);

    assert.equal(state.runs.r1.status, 'running');
    assert.equal(state.runs.r1.stageId, 'implement');
    assert.equal(state.runs.r1.updatedAt, 20);
  });

  it('reduces stage.started and stage.finished, recording the output', () => {
    const state = reduceAll([
      makeEvent(1, { type: 'run.created' }),
      makeEvent(2, { stageId: 'triage', type: 'stage.started' }),
      makeEvent(3, { stageId: 'triage', type: 'stage.finished', data: { output: { decision: 'build' } } }),
    ]);

    assert.equal(state.runs.r1.status, 'running');
    assert.equal(state.runs.r1.stageId, 'triage');
    assert.deepEqual(state.runs.r1.stages.triage, {
      status: 'done',
      startedAt: 20,
      finishedAt: 30,
      output: { decision: 'build' },
    });
    assert.deepEqual(state.runs.r1.outputs.triage, { decision: 'build' });
    assert.equal(state.runs.r1.updatedAt, 30);
  });

  it('reduces gate.opened into an awaiting_gate run and gate.answered clears the gate', () => {
    const opened = reduceAll([makeEvent(1, { type: 'run.created' }), makeEvent(2, { stageId: 'spec', type: 'gate.opened' })]);

    assert.equal(opened.runs.r1.status, 'awaiting_gate');
    assert.equal(opened.runs.r1.stageId, 'spec');
    assert.deepEqual(opened.runs.r1.gate, { stageId: 'spec', openedAt: 20 });
    assert.deepEqual(
      gatedRuns(opened).map(run => run.id),
      ['r1'],
    );

    const answered = applyFactoryEvent(
      opened,
      makeEvent(3, {
        type: 'gate.answered',
        data: { approved: true, feedback: 'ship it' },
      }),
    );

    assert.equal(answered.runs.r1.gate, null);
    assert.deepEqual(answered.runs.r1.gateAnswer, { approved: true, feedback: 'ship it' });
    // The server leaves the status until the engine emits the next stage event.
    assert.deepEqual(
      gatedRuns(answered).map(run => run.id),
      ['r1'],
    );

    const resumed = applyFactoryEvent(answered, makeEvent(4, { stageId: 'implement', type: 'stage.started' }));
    assert.equal(resumed.runs.r1.status, 'running');
    assert.deepEqual(gatedRuns(resumed), []);
  });

  it('reduces run.failed, run.cancelled and run.done', () => {
    const state = reduceAll([
      makeEvent(1, { runId: 'failed', type: 'run.created' }),
      makeEvent(2, { runId: 'failed', type: 'run.failed', data: { error: 'boom' } }),
      makeEvent(3, { runId: 'cancelled', type: 'run.created' }),
      makeEvent(4, { runId: 'cancelled', type: 'run.cancelled' }),
      makeEvent(5, { runId: 'done', type: 'run.created' }),
      makeEvent(6, { runId: 'done', type: 'run.done', data: { report: 'PR ready' } }),
    ]);

    assert.equal(state.runs.failed.status, 'failed');
    assert.equal(state.runs.failed.error, 'boom');
    assert.equal(state.runs.failed.finishedAt, 20);
    assert.equal(state.runs.cancelled.status, 'cancelled');
    assert.equal(state.runs.cancelled.finishedAt, 40);
    assert.equal(state.runs.done.status, 'done');
    assert.equal(state.runs.done.report, 'PR ready');
    assert.equal(state.runs.done.finishedAt, 60);
  });

  it('does not fabricate runs for unknown event types or events referencing a missing run', () => {
    const state = reduceAll([
      makeEvent(1, { type: 'mystery.event', data: { status: 'hacked' } }),
      makeEvent(2, { runId: 'missing', type: 'stage.started', stageId: 'spec' }),
      makeEvent(3, { runId: 'missing', type: 'run.done', data: { report: 'nope' } }),
    ]);

    assert.deepEqual(state.runs, {});
    assert.equal(state.lastSeq, 3);
    assert.deepEqual(
      state.events.map(event => event.seq),
      [1, 2, 3],
    );
  });
});

describe('gatedRuns and filterRuns', () => {
  function sampleState() {
    return reduceAll([
      makeEvent(1, { runId: 'a', type: 'run.created', data: { request: 'a' } }),
      makeEvent(2, { runId: 'a', type: 'gate.opened', stageId: 'spec' }),
      makeEvent(3, { runId: 'b', type: 'run.created', data: { request: 'b' } }),
      makeEvent(4, { runId: 'b', type: 'run.status', data: { status: 'running', stageId: 'build' } }),
      makeEvent(5, { runId: 'c', type: 'run.created', data: { request: 'c' } }),
      makeEvent(6, { runId: 'c', type: 'gate.opened', stageId: 'qa' }),
    ]);
  }

  it('gatedRuns returns only runs awaiting a gate', () => {
    assert.deepEqual(
      gatedRuns(sampleState()).map(run => run.id),
      ['a', 'c'],
    );
  });

  it('filterRuns returns every run when no filters are supplied', () => {
    assert.deepEqual(
      filterRuns(sampleState(), {}).map(run => run.id),
      ['a', 'b', 'c'],
    );
    assert.equal(filterRuns(sampleState()).length, 3);
  });

  it('filterRuns matches on status alone', () => {
    assert.deepEqual(
      filterRuns(sampleState(), { status: 'awaiting_gate' }).map(run => run.id),
      ['a', 'c'],
    );
  });

  it('filterRuns matches on stage alone', () => {
    assert.deepEqual(
      filterRuns(sampleState(), { stage: 'build' }).map(run => run.id),
      ['b'],
    );
  });

  it('filterRuns requires all supplied filters to match', () => {
    assert.deepEqual(
      filterRuns(sampleState(), { status: 'awaiting_gate', stage: 'qa' }).map(run => run.id),
      ['c'],
    );
    assert.deepEqual(filterRuns(sampleState(), { status: 'done', stage: 'qa' }), []);
  });
});

describe('cycleTime', () => {
  it('returns the span from the first start to the last finish across stages', () => {
    const run = {
      stages: {
        triage: { startedAt: 100, finishedAt: 300 },
        build: { startedAt: 200, finishedAt: 500 },
      },
    };

    assert.equal(cycleTime(run), 400);
  });

  it('returns null when a stage has not finished', () => {
    assert.equal(cycleTime({ stages: { build: { startedAt: 100, finishedAt: null } } }), null);
  });

  it('returns null when stages are missing or empty', () => {
    assert.equal(cycleTime({}), null);
    assert.equal(cycleTime({ stages: {} }), null);
    assert.equal(cycleTime(null), null);
  });
});

describe('mapApiError', () => {
  it('preserves an API error envelope without extra fields', () => {
    assert.deepEqual(mapApiError({ error: { code: 'invalid_request', message: 'request must be a non-empty string' } }), {
      code: 'invalid_request',
      message: 'request must be a non-empty string',
    });
  });

  it('derives a code from the HTTP status when the envelope has none', () => {
    assert.deepEqual(mapApiError({ status: 401 }), { code: 'unauthorized', message: 'Unauthorized' });
    assert.deepEqual(mapApiError({ status: 404 }), { code: 'not_found', message: 'Not found' });
    assert.deepEqual(mapApiError({ status: 503 }), { code: 'server_error', message: 'Server error' });
  });

  it('returns safe defaults for unusable input', () => {
    assert.deepEqual(mapApiError(null), { code: 'unknown', message: 'Factory request failed' });
    assert.deepEqual(mapApiError(new Error('')), { code: 'unknown', message: 'Factory request failed' });
  });

  it('never echoes a token from the error or its envelope', () => {
    const secret = 'tok_9f8e7d6c5b4a3210';
    const result = mapApiError({
      error: { code: 'unauthorized', message: `invalid or missing token: Bearer ${secret}` },
      token: secret,
      headers: { authorization: `Bearer ${secret}` },
    });

    assert.deepEqual(Object.keys(result).sort(), ['code', 'message']);
    assert.ok(!JSON.stringify(result).includes(secret));
    assert.ok(result.message.includes('redacted'));
    assert.equal(result.code, 'unauthorized');
  });
});

describe('applySnapshot', () => {
  it('merges runs and blueprint from a REST response without clearing the event stream', () => {
    const state = reduceAll([
      makeEvent(1, { runId: 'a', type: 'run.created', data: { request: 'a' } }),
      makeEvent(2, { runId: 'a', type: 'stage.started', stageId: 'triage' }),
    ]);
    const eventsBefore = state.events;
    const blueprint = { stages: [{ id: 'triage' }] };

    const next = applySnapshot(state, {
      runs: [{ id: 'b', status: 'done', stages: {} }],
      blueprint,
    });

    assert.equal(next.events, eventsBefore);
    assert.equal(next.lastSeq, 2);
    assert.deepEqual(next.runs.b, { id: 'b', status: 'done', stages: {} });
    assert.equal(next.runs.a.status, 'running');
    assert.equal(next.blueprint, blueprint);
    assert.deepEqual(state.blueprint, null);
    assert.deepEqual(Object.keys(state.runs), ['a']);
  });

  it('ignores malformed snapshots without losing state', () => {
    const state = reduceAll([makeEvent(1, { type: 'run.created' })]);

    assert.deepEqual(applySnapshot(state, null), state);
    assert.deepEqual(applySnapshot(state, { runs: 'nope' }).runs, state.runs);
  });
});
