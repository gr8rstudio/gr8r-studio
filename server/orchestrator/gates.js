/**
 * Human gates. An answer is exactly `{ approved: boolean, feedback?: string }`;
 * every operation here is pure — callers own the resulting state.
 */
export class GateError extends Error {
  constructor(message) {
    super(`Invalid gate answer: ${message}`);
    this.name = 'GateError';
  }
}

/** Open a gate that is waiting for a human answer. */
export function openGate({ runId, kind, questions }) {
  return { runId, kind, questions, status: 'awaiting_answer' };
}

/** Throw a descriptive GateError unless the answer has the expected shape. */
export function validateAnswer(answer) {
  if (answer === null || typeof answer !== 'object' || Array.isArray(answer)) {
    throw new GateError('expected an answer object with an "approved" boolean');
  }
  if (typeof answer.approved !== 'boolean') {
    throw new GateError(`approved must be a boolean (received ${typeof answer.approved})`);
  }
  if (answer.feedback !== undefined && typeof answer.feedback !== 'string') {
    throw new GateError(`feedback must be a string when provided (received ${typeof answer.feedback})`);
  }
  return answer;
}

/** Apply a validated answer, returning a new gate and the next stage id. */
export function applyAnswer(gate, answer) {
  validateAnswer(answer);
  const { approved, feedback } = answer;
  const recorded = feedback === undefined ? { approved } : { approved, feedback };
  return {
    gate: { ...gate, status: 'answered', answer: recorded },
    next: approved ? 'implement' : 'spec',
  };
}
