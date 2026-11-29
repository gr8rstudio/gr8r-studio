import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function stageKey(event) {
  return event.stageId ?? (isObject(event.data) ? event.data.stageId : null) ?? 'unknown';
}

function createRunState(event) {
  const data = isObject(event.data) ? event.data : {};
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
    createdAt: event.at,
    updatedAt: event.at,
    finishedAt: null,
    report: null,
  };
}

/** Pure reducer: maps one event onto run state without touching the log or snapshot. */
function reduceRun(run, event) {
  const data = isObject(event.data) ? event.data : {};

  switch (event.type) {
    case 'run.created':
      return createRunState(event);
    case 'run.updated':
      if (!run) return run;
      return { ...run, ...data, id: run.id, updatedAt: event.at };
    case 'run.status':
      if (!run) return run;
      return {
        ...run,
        status: data.status ?? run.status,
        stageId: data.stageId ?? run.stageId,
        updatedAt: event.at,
      };
    case 'stage.started': {
      if (!run) return run;
      const key = stageKey(event);
      return {
        ...run,
        status: 'running',
        stageId: key,
        stages: {
          ...run.stages,
          [key]: { status: 'running', startedAt: event.at, finishedAt: null, output: null },
        },
        updatedAt: event.at,
      };
    }
    case 'stage.finished': {
      if (!run) return run;
      const key = stageKey(event);
      const prior = run.stages[key] ?? {};
      const output = data.output ?? null;
      return {
        ...run,
        stages: {
          ...run.stages,
          [key]: { status: 'done', startedAt: prior.startedAt ?? null, finishedAt: event.at, output },
        },
        outputs: { ...run.outputs, [key]: output },
        updatedAt: event.at,
      };
    }
    case 'gate.opened': {
      if (!run) return run;
      const key = stageKey(event);
      return {
        ...run,
        status: 'awaiting_gate',
        stageId: key,
        gate: { stageId: key, openedAt: event.at },
        gateAnswer: null,
        updatedAt: event.at,
      };
    }
    case 'gate.answered':
      if (!run) return run;
      return { ...run, gate: null, gateAnswer: data, updatedAt: event.at };
    case 'run.failed':
      if (!run) return run;
      return { ...run, status: 'failed', error: data.error ?? null, finishedAt: event.at, updatedAt: event.at };
    case 'run.cancelled':
      if (!run) return run;
      return { ...run, status: 'cancelled', finishedAt: event.at, updatedAt: event.at };
    case 'run.done':
      if (!run) return run;
      return {
        ...run,
        status: 'done',
        report: data.report ?? data.output ?? run.report ?? null,
        finishedAt: event.at,
        updatedAt: event.at,
      };
    default:
      return run;
  }
}

/**
 * In-memory run state derived from an append-only event log.
 * The log is the source of truth; the JSON snapshot is an atomic derived cache.
 */
export function createRunStore({ log, snapshotFile }) {
  const runs = new Map();

  function applyEvent(event) {
    if (!isObject(event) || typeof event.type !== 'string') return;
    const { runId } = event;
    if (typeof runId !== 'string' && typeof runId !== 'number') return;
    const current = runs.get(runId);
    const next = reduceRun(current, event);
    if (next !== current) runs.set(runId, next);
  }

  function getRun(runId) {
    const run = runs.get(runId);
    return run ? structuredClone(run) : undefined;
  }

  function listRuns() {
    return [...runs.values()].map(run => structuredClone(run));
  }

  function createRun(data = {}) {
    const input = isObject(data) ? data : {};
    const runId = input.id ?? input.runId ?? randomUUID();
    const event = log.append({
      runId,
      stageId: input.stageId ?? null,
      type: 'run.created',
      data: { ...input, id: runId },
    });
    applyEvent(event);
    return getRun(runId);
  }

  function patchRun(runId, patch = {}) {
    const input = isObject(patch) ? patch : {};
    const event = log.append({ runId, stageId: input.stageId ?? null, type: 'run.updated', data: input });
    applyEvent(event);
    return getRun(runId);
  }

  function rebuild() {
    runs.clear();
    for (const event of log.read()) applyEvent(event);
    return listRuns();
  }

  function save() {
    fs.mkdirSync(path.dirname(snapshotFile), { recursive: true });
    const temp = `${snapshotFile}.${process.pid}.${randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ lastSeq: log.lastSeq, runs: listRuns() }));
    fs.renameSync(temp, snapshotFile);
    return { lastSeq: log.lastSeq, runs: listRuns() };
  }

  function readSnapshot() {
    if (!fs.existsSync(snapshotFile)) return null;
    try {
      const snapshot = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));
      if (!isObject(snapshot) || !Number.isInteger(snapshot.lastSeq) || !Array.isArray(snapshot.runs)) return null;
      return snapshot;
    } catch {
      return null;
    }
  }

  const snapshot = readSnapshot();
  if (snapshot && snapshot.lastSeq <= log.lastSeq) {
    for (const run of snapshot.runs) {
      if (isObject(run) && (typeof run.id === 'string' || typeof run.id === 'number')) runs.set(run.id, run);
    }
    for (const event of log.read()) {
      if (event.seq > snapshot.lastSeq) applyEvent(event);
    }
  } else {
    rebuild();
  }

  return { createRun, patchRun, applyEvent, getRun, listRuns, rebuild, save };
}
