/**
 * FIFO concurrency queue. A run releases its slot while waiting at a human gate
 * and re-enters through start() once the answer arrives; no external dependencies.
 */
export function createQueue({ concurrency = 2 } = {}) {
  const tasks = new Map();
  const running = new Set();
  const pending = [];
  const idleWaiters = new Set();
  let pumping = false;

  function notifyIdle() {
    if (running.size > 0 || pending.length > 0) return;
    for (const resolve of idleWaiters) resolve();
    idleWaiters.clear();
  }

  function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (running.size < concurrency && pending.length > 0) {
        const runId = pending.shift();
        running.add(runId);
        tasks.get(runId).run();
      }
      notifyIdle();
    } finally {
      pumping = false;
    }
  }

  return {
    enqueue({ runId, run }) {
      tasks.set(runId, { run });
      pending.push(runId);
      pump();
    },
    release(runId) {
      if (!running.delete(runId)) return;
      pump();
    },
    start(runId) {
      if (!tasks.has(runId) || running.has(runId) || pending.includes(runId)) return;
      pending.push(runId);
      pump();
    },
    running() {
      return [...running];
    },
    pending() {
      return [...pending];
    },
    waitUntilIdle() {
      if (running.size === 0 && pending.length === 0) return Promise.resolve();
      return new Promise(resolve => idleWaiters.add(resolve));
    },
  };
}
