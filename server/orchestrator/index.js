import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createEventLog } from './events.js';
import { createRunStore } from './store.js';
import { createQueue } from './queue.js';
import { createEngine } from './engine.js';
import { openGate, applyAnswer } from './gates.js';
import { addWorktree as realAddWorktree, removeWorktree as realRemoveWorktree } from './worktree.js';

function slugify(text) {
  return (
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'task'
  );
}

/**
 * Factory facade: owns runs, gates, the concurrency queue and worktree cleanup.
 * It never merges, pushes, deploys or deletes remote refs.
 */
export function createFactory({ config, stateDir, runner, log: suppliedLog, concurrency = 2, worktree = {} }) {
  const log = suppliedLog || createEventLog(path.join(stateDir, 'events.ndjson'));
  const store = createRunStore({ log, snapshotFile: path.join(stateDir, 'runs.json') });
  const queue = createQueue({ concurrency });
  const ops = {
    add: worktree.addWorktree || realAddWorktree,
    remove: worktree.removeWorktree || realRemoveWorktree,
  };
  const controllers = new Map();
  const overrides = new Map();
  const cleaned = new Set();
  const engine = createEngine({
    config,
    store,
    log,
    runner: { run: request => (overrides.get(request.runId) || runner).run(request) },
  });

  function emit(runId, stageId, type, data) {
    const event = log.append({ runId, stageId, type, data });
    store.applyEvent(event);
    return event;
  }

  async function cleanup(runId) {
    if (cleaned.has(runId)) return;
    cleaned.add(runId);
    const run = store.getRun(runId);
    if (run?.worktree?.path) {
      await ops.remove({ repo: config.targetRepo, path: run.worktree.path });
    }
    overrides.delete(runId);
    controllers.delete(runId);
  }

  async function drive(runId, stageId) {
    try {
      let current = stageId;
      while (current && current !== 'end') {
        const outcome = await engine.executeStage(runId, current, {
          signal: controllers.get(runId)?.signal,
        });
        if (outcome.status === 'awaiting_gate') {
          queue.release(runId);
          return;
        }
        if (outcome.status === 'done') {
          await cleanup(runId);
          queue.release(runId);
          return;
        }
        current = outcome.next;
      }
      await cleanup(runId);
      queue.release(runId);
    } catch {
      // The engine already recorded run.failed; release resources and let callers inspect state.
      await cleanup(runId);
      queue.release(runId);
    }
  }

  function startRun({ id, request, runner: runOverride, source = 'manual' } = {}) {
    if (typeof request !== 'string' || !request.trim()) {
      throw new TypeError('startRun requires a non-empty request');
    }
    const runId = id ?? randomUUID();
    store.createRun({ id: runId, request, source, status: 'queued' });
    controllers.set(runId, new AbortController());
    if (runOverride) overrides.set(runId, runOverride);
    return Promise.resolve(ops.add({ repo: config.targetRepo, runId, slug: slugify(request), base: config.defaultBranch }))
      .then(worktree => store.patchRun(runId, { worktree }))
      .then(() => {
        queue.enqueue({ runId, run: () => drive(runId, config.start) });
        return store.getRun(runId);
      })
      .catch(error => {
        emit(runId, null, 'run.failed', { error: error.message });
        queue.release(runId);
        return store.getRun(runId);
      });
  }

  function answerGate(runId, answer) {
    const run = store.getRun(runId);
    if (!run || run.status !== 'awaiting_gate') {
      throw new Error(`run ${runId} is not awaiting a gate`);
    }
    const { next } = applyAnswer(openGate({ runId, kind: 'spec_approval', questions: [] }), answer);
    emit(runId, run.stageId, 'gate.answered', { answer, next });
    queue.enqueue({ runId, run: () => drive(runId, next) });
    return store.getRun(runId);
  }

  async function cancel(runId) {
    const controller = controllers.get(runId);
    if (controller) controller.abort();
    emit(runId, null, 'run.cancelled', { reason: 'cancelled by user' });
    await cleanup(runId);
    queue.release(runId);
    return store.getRun(runId);
  }

  return {
    startRun,
    answerGate,
    cancel,
    getRun: store.getRun,
    listRuns: store.listRuns,
    subscribe: log.subscribe,
    running: queue.running,
    pending: queue.pending,
    waitUntilIdle: queue.waitUntilIdle,
    save: store.save,
  };
}
