import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { applyAnswer, GateError, openGate, validateAnswer } from '../../../server/orchestrator/gates.js';

describe('openGate', () => {
  it('opens a gate in the awaiting_answer state', () => {
    const questions = [{ id: 'approve', text: 'Ship this spec?' }];
    const gate = openGate({ runId: 'r1', kind: 'spec', questions });

    assert.equal(gate.status, 'awaiting_answer');
    assert.equal(gate.runId, 'r1');
    assert.equal(gate.kind, 'spec');
    assert.deepEqual(gate.questions, questions);
  });
});

describe('validateAnswer', () => {
  it('accepts an approval without feedback', () => {
    assert.doesNotThrow(() => validateAnswer({ approved: true }));
  });

  it('accepts a rejection with feedback', () => {
    assert.doesNotThrow(() => validateAnswer({ approved: false, feedback: 'Clarify the scope first' }));
  });

  it('rejects a non-boolean approved value with a descriptive GateError', () => {
    assert.throws(
      () => validateAnswer({ approved: 'yes' }),
      error => error instanceof GateError && /approved.*boolean/i.test(error.message),
    );
  });

  it('rejects a missing approved value', () => {
    assert.throws(() => validateAnswer({ feedback: 'looks good' }), GateError);
  });

  it('rejects non-string feedback with a descriptive GateError', () => {
    assert.throws(
      () => validateAnswer({ approved: false, feedback: 42 }),
      error => error instanceof GateError && /feedback.*string/i.test(error.message),
    );
  });

  it('rejects a null answer', () => {
    assert.throws(
      () => validateAnswer(null),
      error => error instanceof GateError && /answer/i.test(error.message),
    );
  });
});

describe('applyAnswer', () => {
  it('advances to implement and marks the gate answered when approved', () => {
    const gate = openGate({ runId: 'r1', kind: 'spec', questions: [] });
    const result = applyAnswer(gate, { approved: true });

    assert.equal(result.next, 'implement');
    assert.equal(result.gate.status, 'answered');
    assert.deepEqual(result.gate.answer, { approved: true });
  });

  it('stays on spec and records feedback when not approved', () => {
    const gate = openGate({ runId: 'r2', kind: 'spec', questions: [] });
    const result = applyAnswer(gate, { approved: false, feedback: 'Add error handling' });

    assert.equal(result.next, 'spec');
    assert.equal(result.gate.status, 'answered');
    assert.deepEqual(result.gate.answer, { approved: false, feedback: 'Add error handling' });
  });

  it('does not mutate the original gate', () => {
    const gate = openGate({ runId: 'r3', kind: 'spec', questions: [{ id: 'q1' }] });
    const before = structuredClone(gate);

    applyAnswer(gate, { approved: true });

    assert.deepEqual(gate, before);
  });

  it('rejects an invalid answer instead of applying it', () => {
    const gate = openGate({ runId: 'r4', kind: 'spec', questions: [] });

    assert.throws(() => applyAnswer(gate, { approved: 1 }), GateError);
  });
});
