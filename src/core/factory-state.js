/**
 * Pure state helpers for the factory UI. This module must stay free of DOM and browser globals so
 * it can be unit-tested with node:test. Run state mirrors server/orchestrator/store.js.
 */

const EVENT_LIMIT = 500;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const DEFAULT_ERROR = { code: 'unknown', message: 'Factory request failed' };
const STATUS_CODES = { 400: 'bad_request', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 429: 'rate_limited' };
const STATUS_MESSAGES = { 400: 'Bad request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not found', 409: 'Conflict', 429: 'Too many requests' };

export function initialFactoryState() {
  return { status: 'disconnected', error: null, blueprint: null, runs: {}, events: [], lastSeq: 0 };
}

function stageKey(event) {
  return event.stageId ?? (isObject(event.data) ? event.data.stageId : null) ?? 'unknown';
}

function createRunState(event, data) {
  const at = event.at ?? null;
  return {
    ...data,
    id: event.runId,
    status: data.status ?? 'queued',
    stageId: data.stageId ?? null,
    stages: {},
    outputs: {},
    gate: null,
    gateAnswer: null,
    error: null,
    createdAt: at,
    updatedAt: at,
    finishedAt: null,
    report: null,
  };
}

/** Map one server event onto run state; returns the same run when the type has no run effect. */
function reduceRun(run, event, data) {
  const at = event.at ?? null;

  switch (event.type) {
    case 'run.created':
      return createRunState(event, data);
    case 'run.updated':
      if (!run) return run;
      return { ...run, ...data, id: run.id, updatedAt: at };
    case 'run.status':
      if (!run) return run;
      return { ...run, status: data.status ?? run.status, stageId: data.stageId ?? run.stageId, updatedAt: at };
    case 'stage.started': {
      if (!run) return run;
      const key = stageKey(event);
      return {
        ...run,
        status: 'running',
        stageId: key,
        stages: { ...run.stages, [key]: { status: 'running', startedAt: at, finishedAt: null, output: null } },
        updatedAt: at,
      };
    }
    case 'stage.finished': {
      if (!run) return run;
      const key = stageKey(event);
      const prior = run.stages[key] ?? {};
      const output = data.output ?? null;
      return {
        ...run,
        stages: { ...run.stages, [key]: { status: 'done', startedAt: prior.startedAt ?? null, finishedAt: at, output } },
        outputs: { ...run.outputs, [key]: output },
        updatedAt: at,
      };
    }
    case 'gate.opened': {
      if (!run) return run;
      const key = stageKey(event);
      return {
        ...run,
        status: 'awaiting_gate',
        stageId: key,
        gate: { stageId: key, openedAt: at },
        gateAnswer: null,
        updatedAt: at,
      };
    }
    case 'gate.answered':
      if (!run) return run;
      return { ...run, gate: null, gateAnswer: data, updatedAt: at };
    case 'run.failed':
      if (!run) return run;
      return { ...run, status: 'failed', error: data.error ?? null, finishedAt: at, updatedAt: at };
    case 'run.cancelled':
      if (!run) return run;
      return { ...run, status: 'cancelled', finishedAt: at, updatedAt: at };
    case 'run.done':
      if (!run) return run;
      return {
        ...run,
        status: 'done',
        report: data.report ?? data.output ?? run.report ?? null,
        finishedAt: at,
        updatedAt: at,
      };
    default:
      return run;
  }
}

/** Append an accepted event, dedupe by seq, cap the log at 500 and reduce any run mutation. */
export function applyFactoryEvent(state, event) {
  if (!isObject(event) || !Number.isInteger(event.seq) || event.seq <= 0 || event.seq <= state.lastSeq) return state;

  const data = isObject(event.data) ? event.data : {};
  const runId = event.runId;
  let runs = state.runs;
  if (typeof runId === 'string' || typeof runId === 'number') {
    const current = runs[runId] ?? null;
    const next = reduceRun(current, event, data);
    if (next !== current) runs = { ...runs, [runId]: next };
  }

  const events = [...state.events, event];
  if (events.length > EVENT_LIMIT) events.splice(0, events.length - EVENT_LIMIT);

  return { ...state, runs, events, lastSeq: event.seq };
}

export function gatedRuns(state) {
  return Object.values(state?.runs ?? {}).filter(run => run?.status === 'awaiting_gate');
}

export function filterRuns(state, filters) {
  const { status, stage } = isObject(filters) ? filters : {};
  return Object.values(state?.runs ?? {}).filter(run => (status == null || run?.status === status) && (stage == null || run?.stageId === stage));
}

/** Milliseconds from the earliest start to the latest finish, or null when no complete pair exists. */
export function cycleTime(run) {
  const stages = isObject(run?.stages) ? Object.values(run.stages) : [];
  const times = key => stages.map(stage => stage?.[key]).filter(value => typeof value === 'number' && Number.isFinite(value));
  const started = times('startedAt');
  const finished = times('finishedAt');
  if (!started.length || !finished.length) return null;
  return Math.max(...finished) - Math.min(...started);
}

/** Strip credential-shaped values from a server/thrown error message before showing it in the UI. */
function sanitizeMessage(message) {
  if (typeof message !== 'string') return '';
  return message
    .trim()
    .replace(/Bearer\s+[^\s,;"']+/gi, 'Bearer [redacted]')
    .replace(/((?:api[_-]?key|token|secret|authorization)\s*[:=]\s*["']?)[^\s"',;]+/gi, '$1[redacted]')
    .replace(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi, '[redacted]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]');
}

function normalizeCode(value) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_-]*$/i.test(value) || value.length > 64) return null;
  return /\b[A-Za-z0-9_-]{32,}\b/.test(value) ? null : value.toLowerCase();
}

/** Map a failed fetch/API response to a display-safe { code, message } pair. */
export function mapApiError(error) {
  const raw = isObject(error) ? error : {};
  const payload = isObject(raw.error) ? raw.error : {};
  const status = Number.isInteger(raw.status) ? raw.status : Number.isInteger(raw.statusCode) ? raw.statusCode : null;
  const fallbackCode = status ? (STATUS_CODES[status] ?? (status >= 500 ? 'server_error' : status >= 400 ? 'request_failed' : 'unknown')) : DEFAULT_ERROR.code;

  const code = normalizeCode(payload.code) ?? fallbackCode;
  const message =
    sanitizeMessage(payload.message) ||
    sanitizeMessage(raw.message) ||
    (status ? (STATUS_MESSAGES[status] ?? (status >= 500 ? 'Server error' : DEFAULT_ERROR.message)) : DEFAULT_ERROR.message);

  return { code, message };
}

/** Merge REST response data into state; the SSE event stream and lastSeq are left untouched. */
export function applySnapshot(state, snapshot) {
  if (!isObject(snapshot)) return state;
  const next = { ...state };

  if ('blueprint' in snapshot) next.blueprint = snapshot.blueprint ?? null;

  if (Array.isArray(snapshot.runs)) {
    const runs = {};
    for (const run of snapshot.runs) {
      if (isObject(run) && (typeof run.id === 'string' || typeof run.id === 'number')) runs[run.id] = run;
    }
    next.runs = { ...state.runs, ...runs };
  } else if (isObject(snapshot.runs)) {
    next.runs = { ...state.runs, ...snapshot.runs };
  }

  return next;
}
