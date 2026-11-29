import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createQueue } from '../../../server/orchestrator/queue.js';

function recorder(started) {
  return runId => () => started.push(runId);
}

describe('createQueue', () => {
  it('starts runs immediately up to the default concurrency of two', () => {
    const queue = createQueue();
    const started = [];
    const run = recorder(started);

    queue.enqueue({ runId: 'r1', run: run('r1') });
    queue.enqueue({ runId: 'r2', run: run('r2') });

    assert.deepEqual(started, ['r1', 'r2']);
    assert.deepEqual(queue.running(), ['r1', 'r2']);
    assert.deepEqual(queue.pending(), []);
  });

  it('queues extra runs in FIFO order and starts them as slots free', () => {
    const queue = createQueue();
    const started = [];
    const run = recorder(started);

    for (const id of ['r1', 'r2', 'r3', 'r4']) queue.enqueue({ runId: id, run: run(id) });

    assert.deepEqual(started, ['r1', 'r2']);
    assert.deepEqual(queue.running(), ['r1', 'r2']);
    assert.deepEqual(queue.pending(), ['r3', 'r4']);

    queue.release('r1');
    assert.deepEqual(started, ['r1', 'r2', 'r3']);
    assert.deepEqual(queue.running(), ['r2', 'r3']);
    assert.deepEqual(queue.pending(), ['r4']);

    queue.release('r2');
    assert.deepEqual(started, ['r1', 'r2', 'r3', 'r4']);
    assert.deepEqual(queue.running(), ['r3', 'r4']);
    assert.deepEqual(queue.pending(), []);
  });

  it('honours a custom concurrency limit', () => {
    const queue = createQueue({ concurrency: 1 });
    const started = [];
    const run = recorder(started);

    queue.enqueue({ runId: 'r1', run: run('r1') });
    queue.enqueue({ runId: 'r2', run: run('r2') });

    assert.deepEqual(started, ['r1']);
    assert.deepEqual(queue.running(), ['r1']);
    assert.deepEqual(queue.pending(), ['r2']);
  });

  it('lets a released slot be refilled while the gated run is still known to the queue', () => {
    const queue = createQueue();
    const started = [];
    const run = recorder(started);

    queue.enqueue({ runId: 'r1', run: run('r1') });
    queue.enqueue({ runId: 'r2', run: run('r2') });

    queue.release('r1'); // r1 is waiting at a human gate
    assert.deepEqual(queue.running(), ['r2']);

    queue.enqueue({ runId: 'r3', run: run('r3') });
    assert.deepEqual(started, ['r1', 'r2', 'r3']);
    assert.deepEqual(queue.running(), ['r2', 'r3']);
    assert.deepEqual(queue.pending(), []);

    queue.start('r1'); // answer arrives; r1 resumes but must wait for a slot
    assert.deepEqual(queue.running(), ['r2', 'r3']);
    assert.deepEqual(queue.pending(), ['r1']);
    assert.deepEqual(started, ['r1', 'r2', 'r3']);

    queue.release('r2');
    assert.deepEqual(started, ['r1', 'r2', 'r3', 'r1']);
    assert.deepEqual(queue.running(), ['r3', 'r1']);
    assert.deepEqual(queue.pending(), []);
  });

  it('resolves waitUntilIdle only once nothing is running or pending', async () => {
    const queue = createQueue();
    queue.enqueue({ runId: 'r1', run: () => {} });

    let resolved = false;
    const idle = queue.waitUntilIdle().then(() => {
      resolved = true;
    });
    await Promise.resolve();
    assert.equal(resolved, false);

    queue.release('r1');
    await idle;
    assert.equal(resolved, true);
  });

  it('resolves waitUntilIdle immediately when the queue is empty', async () => {
    const queue = createQueue();
    await queue.waitUntilIdle();
  });
});
