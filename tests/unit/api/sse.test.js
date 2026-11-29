import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { backfill, formatEventBlock, formatFrame, formatKeepAlive, parseLastEventId } from '../../../server/api/sse.js';

function event(overrides = {}) {
  return {
    schemaVersion: 1,
    seq: 7,
    at: 1700000000000,
    runId: 'run-1',
    stageId: 'stage-build',
    type: 'stage.completed',
    data: { ok: true },
    ...overrides,
  };
}

describe('formatFrame', () => {
  it('emits id, event and whole-event JSON data fields terminated by a blank line', () => {
    assert.equal(
      formatFrame(event()),
      'id: 7\n' +
        'event: stage.completed\n' +
        'data: {"schemaVersion":1,"seq":7,"at":1700000000000,"runId":"run-1","stageId":"stage-build","type":"stage.completed","data":{"ok":true}}\n' +
        '\n',
    );
  });

  it('keeps a multi-line string payload escaped inside one valid data field', () => {
    const input = event({ type: 'log.line', data: { message: 'first line\nsecond line' } });
    const frame = formatFrame(input);
    const dataLines = frame.split('\n').filter(line => line.startsWith('data:'));

    assert.equal(dataLines.length, 1, 'a raw newline must not split the SSE data field');
    assert.deepEqual(JSON.parse(dataLines[0].slice('data: '.length)), input);
    assert.ok(frame.endsWith('\n\n'), 'the frame must end with a blank line');
  });
});

describe('formatKeepAlive', () => {
  it('emits a single SSE comment line terminated by a blank line', () => {
    assert.equal(formatKeepAlive(), ': keep-alive\n\n');
  });
});

describe('parseLastEventId', () => {
  it('parses valid positive integers from strings and numbers', () => {
    assert.equal(parseLastEventId('42'), 42);
    assert.equal(parseLastEventId(' 12 '), 12);
    assert.equal(parseLastEventId(3), 3);
  });

  it('returns null for missing, negative, zero, non-integer and non-numeric values', () => {
    const invalid = [undefined, null, '', '   ', 'abc', '-1', '-2', '1.5', 'Infinity', 'NaN', '1e3', '0', 0, -1, 1.5, Infinity, NaN, {}];
    for (const value of invalid) {
      assert.equal(parseLastEventId(value), null, `expected ${String(value)} to be rejected`);
    }
  });
});

describe('backfill', () => {
  const events = [event({ seq: 1 }), event({ seq: 2 }), event({ seq: 3 })];

  it('returns only events newer than the last sequence, in order', () => {
    assert.deepEqual(backfill(events, 1), [events[1], events[2]]);
    assert.deepEqual(backfill(events, '2'), [events[2]]);
  });

  it('returns every event when the last sequence is missing or invalid', () => {
    for (const lastSeq of [null, undefined, '', 'abc', '-1', '1.5', 'Infinity', 0]) {
      assert.deepEqual(backfill(events, lastSeq), events, `expected all events for ${String(lastSeq)}`);
    }
  });

  it('does not mutate the supplied event list', () => {
    const snapshot = [...events];
    backfill(events, 1);
    assert.deepEqual(events, snapshot);
  });
});

describe('formatEventBlock', () => {
  it('concatenates frames so a replay can be written as one block', () => {
    const events = [event({ seq: 1 }), event({ seq: 2 })];
    assert.equal(formatEventBlock(events), formatFrame(events[0]) + formatFrame(events[1]));
    assert.equal(formatEventBlock([]), '');
  });

  it('replays only the events selected by backfill', () => {
    const events = [event({ seq: 1 }), event({ seq: 2 })];
    assert.equal(formatEventBlock(backfill(events, 1)), formatFrame(events[1]));
  });
});
