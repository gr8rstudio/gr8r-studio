import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createEventLog } from '../../server/orchestrator/events.js';
import { createAuth } from '../../server/api/auth.js';
import { createApp } from '../../server/api/app.js';

const token = 'test-token';

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-events-'));
  const log = createEventLog(path.join(dir, 'events.ndjson'));
  let unsubscribed = 0;
  const factory = {
    subscribe(notify) {
      const off = log.subscribe(notify);
      return () => {
        unsubscribed += 1;
        off();
      };
    },
  };
  const config = { name: 'test', start: 'triage', stages: {} };
  const app = createApp({ factory, config, auth: createAuth({ token }), log });
  return { app, log, config, dir, unsubscribed: () => unsubscribed };
}

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

function frameReader(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  return {
    async next() {
      for (;;) {
        const end = buffered.indexOf('\n\n');
        if (end !== -1) {
          const frame = buffered.slice(0, end + 2);
          buffered = buffered.slice(end + 2);
          return frame;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error('SSE stream ended before a frame arrived');
        buffered += decoder.decode(value, { stream: true });
      }
    },
    cancel: () => reader.cancel(),
  };
}

async function waitFor(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.ok(predicate(), 'condition was not met before the timeout');
}

describe('events API', () => {
  it('requires the API token and rejects an invalid Last-Event-ID', async () => {
    const { app } = setup();
    const { base, close } = await listen(app);
    try {
      const denied = await fetch(`${base}/api/events`);
      assert.equal(denied.status, 401);
      assert.deepEqual(await denied.json(), {
        error: { code: 'unauthorized', message: 'invalid or missing token' },
      });

      const invalid = await fetch(`${base}/api/events`, {
        headers: { authorization: `Bearer ${token}`, 'last-event-id': 'not-a-seq' },
      });
      assert.equal(invalid.status, 400);
      const body = await invalid.json();
      assert.equal(body.error.code, 'invalid_last_event_id');
      assert.equal(typeof body.error.message, 'string');
    } finally {
      await close();
    }
  });

  it('streams SSE headers and emits id/event/data frames for newly appended events', async () => {
    const { app, log } = setup();
    const { base, close } = await listen(app);
    const controller = new AbortController();
    try {
      const response = await fetch(`${base}/api/events`, {
        headers: { authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'text/event-stream');
      assert.equal(response.headers.get('cache-control'), 'no-cache');
      assert.equal(response.headers.get('connection'), 'keep-alive');
      assert.equal(response.headers.get('x-accel-buffering'), 'no');

      const frames = frameReader(response);
      const appended = log.append({ type: 'stage.completed', data: { ok: true } });
      const frame = await frames.next();
      assert.match(frame, new RegExp(`^id: ${appended.seq}\n`));
      assert.match(frame, /^event: stage\.completed\n/m);
      assert.match(frame, /^data: .*"ok":true/m);
      assert.ok(frame.endsWith('\n\n'));
      await frames.cancel();
    } finally {
      controller.abort();
      await close();
    }
  });

  it('replays only events newer than Last-Event-ID before streaming live ones', async () => {
    const { app, log } = setup();
    log.append({ runId: 'run-1', type: 'run.created' });
    log.append({ runId: 'run-1', type: 'stage.started' });
    log.append({ runId: 'run-1', type: 'stage.finished' });

    const { base, close } = await listen(app);
    const controller = new AbortController();
    try {
      const response = await fetch(`${base}/api/events`, {
        headers: { authorization: `Bearer ${token}`, 'last-event-id': '1' },
        signal: controller.signal,
      });
      assert.equal(response.status, 200);
      const frames = frameReader(response);

      const replayed2 = await frames.next();
      assert.match(replayed2, /^id: 2\n/);
      assert.match(replayed2, /^event: stage\.started\n/m);
      const replayed3 = await frames.next();
      assert.match(replayed3, /^id: 3\n/);
      assert.match(replayed3, /^event: stage\.finished\n/m);

      const live = log.append({ runId: 'run-1', type: 'gate.opened' });
      const liveFrame = await frames.next();
      assert.match(liveFrame, new RegExp(`^id: ${live.seq}\n`));
      assert.match(liveFrame, /^event: gate\.opened\n/m);
      await frames.cancel();
    } finally {
      controller.abort();
      await close();
    }
  });

  it('unsubscribes from the factory when the client closes the stream', async () => {
    const { app, unsubscribed } = setup();
    const { base, close } = await listen(app);
    const controller = new AbortController();
    try {
      const response = await fetch(`${base}/api/events`, {
        headers: { authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      assert.equal(response.status, 200);
      await response.body.getReader().cancel();
      await waitFor(() => unsubscribed() === 1);
    } finally {
      controller.abort();
      await close();
    }
  });
});
