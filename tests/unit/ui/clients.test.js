import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createApiClient, FactoryApiError } from '../../../src/core/api.js';
import { createEventSourceClient, parseSseBlock } from '../../../src/core/eventsource.js';

const TOKEN = 'factory-secret-token-do-not-leak';

function fakeFetch(responder = () => jsonResponse({ ok: true })) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    return responder(url, init);
  };
  return { calls, impl };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function frame(id, type, payload) {
  return `id: ${id}\nevent: ${type}\ndata: ${JSON.stringify({ seq: id, type, ...payload })}\n\n`;
}

function createFakeEventSource() {
  const instances = [];

  class FakeEventSource {
    constructor(url) {
      this.url = url;
      this.onmessage = null;
      this.listeners = new Map();
      this.closed = false;
      instances.push(this);
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }

    emit(block, type = 'message') {
      const message = { data: block, lastEventId: '' };
      if (type === 'message' && this.onmessage) this.onmessage(message);
      for (const fn of this.listeners.get(type) ?? []) fn(message);
    }

    close() {
      this.closed = true;
    }
  }

  return { FakeEventSource, instances };
}

function createScheduler() {
  const pending = [];
  let scheduled = 0;
  return {
    schedule(callback) {
      scheduled += 1;
      pending.push(callback);
      return scheduled;
    },
    flush() {
      const callbacks = pending.splice(0);
      for (const callback of callbacks) callback();
    },
    get scheduled() {
      return scheduled;
    },
    get pending() {
      return pending.length;
    },
  };
}

describe('createApiClient — requests', () => {
  it('health() GETs /api/health with the bearer token and returns parsed JSON', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({ ok: true, config: 'factory' }));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    const result = await client.health();

    assert.deepEqual(result, { ok: true, config: 'factory' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/health');
    assert.equal(calls[0].init.method, 'GET');
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  });

  it('blueprint() and listRuns() GET their endpoints with the bearer token', async () => {
    const bodies = {
      '/api/blueprint': { name: 'factory', stages: ['spec', 'build'] },
      '/api/runs': [{ id: 'r1' }],
    };
    const { calls, impl } = fakeFetch(url => jsonResponse(bodies[url]));
    const client = createApiClient({ base: '/api', token: TOKEN, fetchImpl: impl });

    assert.deepEqual(await client.blueprint(), bodies['/api/blueprint']);
    assert.deepEqual(await client.listRuns(), bodies['/api/runs']);
    assert.equal(calls[0].url, '/api/blueprint');
    assert.equal(calls[1].url, '/api/runs');
    for (const call of calls) {
      assert.equal(call.init.method, 'GET');
      assert.equal(call.init.headers.Authorization, `Bearer ${TOKEN}`);
    }
  });

  it('getRun() encodes the run id in the URL', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({ id: 'r/1' }));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    assert.deepEqual(await client.getRun('r/1'), { id: 'r/1' });
    assert.equal(calls[0].url, '/api/runs/r%2F1');
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  });

  it('startRun() POSTs a JSON { request } body', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({ id: 'r2' }, 201));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    assert.deepEqual(await client.startRun('build the thing'), { id: 'r2' });
    assert.equal(calls[0].url, '/api/runs');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
    assert.deepEqual(JSON.parse(calls[0].init.body), { request: 'build the thing' });
  });

  it('answerGate() POSTs the answer as JSON', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({ status: 'answered' }));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });
    const answer = { approved: false, feedback: 'Clarify the scope' };

    assert.deepEqual(await client.answerGate('r3', answer), { status: 'answered' });
    assert.equal(calls[0].url, '/api/runs/r3/answer');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
    assert.deepEqual(JSON.parse(calls[0].init.body), answer);
  });

  it('cancel() POSTs to the cancel endpoint with the bearer token', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({ status: 'cancelled' }));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    assert.deepEqual(await client.cancel('r4'), { status: 'cancelled' });
    assert.equal(calls[0].url, '/api/runs/r4/cancel');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  });

  it('honours a custom base path', async () => {
    const { calls, impl } = fakeFetch();
    const client = createApiClient({ base: '/factory-api', token: TOKEN, fetchImpl: impl });

    await client.listRuns();

    assert.equal(calls[0].url, '/factory-api/runs');
  });
});

describe('createApiClient — error mapping and token safety', () => {
  it('throws FactoryApiError carrying the server code, message and status', async () => {
    const { impl } = fakeFetch(() => jsonResponse({ error: { code: 'unauthorized', message: 'invalid or missing token' } }, 401));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    await assert.rejects(
      () => client.getRun('r1'),
      error => {
        assert.ok(error instanceof FactoryApiError);
        assert.equal(error.code, 'unauthorized');
        assert.equal(error.message, 'invalid or missing token');
        assert.equal(error.status, 401);
        return true;
      },
    );
  });

  it('maps a 404 body through the same error shape', async () => {
    const { impl } = fakeFetch(() => jsonResponse({ error: { code: 'not_found', message: 'run not found' } }, 404));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    await assert.rejects(
      () => client.answerGate('missing', { approved: true }),
      error => error instanceof FactoryApiError && error.code === 'not_found' && error.message === 'run not found',
    );
  });

  it('maps a non-JSON error body to a generic error without leaking the token', async () => {
    const { impl } = fakeFetch(async () => ({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    }));
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    await assert.rejects(
      () => client.health(),
      error => {
        assert.ok(error instanceof FactoryApiError);
        assert.equal(error.status, 502);
        assert.equal(typeof error.code, 'string');
        assert.ok(error.code.length > 0);
        assert.ok(!error.message.includes(TOKEN));
        assert.ok(!error.message.includes('Unexpected token'));
        return true;
      },
    );
  });

  it('maps a rejected fetch to FactoryApiError with a safe message', async () => {
    const { impl } = fakeFetch(async () => {
      throw new Error(`socket failed for ${TOKEN}`);
    });
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    await assert.rejects(
      () => client.listRuns(),
      error => {
        assert.ok(error instanceof FactoryApiError);
        assert.equal(error.code, 'network_error');
        assert.ok(!error.message.includes(TOKEN));
        return true;
      },
    );
  });

  it('never puts the token in a request URL, body, error or returned object', async () => {
    const { calls, impl } = fakeFetch(url => {
      if (url.endsWith('/runs/r5')) {
        return jsonResponse({ error: { code: 'not_found', message: 'run not found' } }, 404);
      }
      return jsonResponse({ id: 'r5', ok: true });
    });
    const client = createApiClient({ token: TOKEN, fetchImpl: impl });

    const result = await client.startRun('make it');
    await client.getRun('r5').catch(() => undefined);

    assert.ok(!JSON.stringify(result).includes(TOKEN));
    for (const call of calls) {
      assert.ok(!call.url.includes(TOKEN));
      assert.ok(!JSON.stringify(call.init.body ?? {}).includes(TOKEN));
    }
    await assert.rejects(
      () => client.getRun('r5'),
      error => {
        const serialized = JSON.stringify({ code: error.code, message: error.message, status: error.status });
        assert.ok(!serialized.includes(TOKEN));
        return true;
      },
    );
  });
});

describe('parseSseBlock', () => {
  it('parses id, event and JSON data', () => {
    const block = 'id: 7\nevent: stage.finished\ndata: {"seq":7,"type":"stage.finished","data":{"ok":true}}\n\n';

    assert.deepEqual(parseSseBlock(block), {
      id: '7',
      event: 'stage.finished',
      data: { seq: 7, type: 'stage.finished', data: { ok: true } },
    });
  });

  it('joins multi-line data fields before parsing JSON', () => {
    const block = 'id: 2\nevent: message\ndata: {"a":\ndata: 1}\n\n';

    assert.deepEqual(parseSseBlock(block), { id: '2', event: 'message', data: { a: 1 } });
  });

  it('returns raw data text when it is not valid JSON', () => {
    assert.deepEqual(parseSseBlock('id: 3\ndata: hello world\n\n'), {
      id: '3',
      event: null,
      data: 'hello world',
    });
  });

  it('skips comments, blank blocks and blocks without data', () => {
    for (const block of ['', '\n\n', ': keep-alive\n\n', 'id: 4\n\n', 'event: ping\n\n']) {
      assert.equal(parseSseBlock(block), null, `expected ${JSON.stringify(block)} to be skipped`);
    }
  });

  it('tolerates CRLF line endings and uses the last id/event field', () => {
    const block = 'id: 1\r\nid: 9\r\nevent: old\r\nevent: new\r\ndata: 42\r\n\r\n';

    assert.deepEqual(parseSseBlock(block), { id: '9', event: 'new', data: 42 });
  });
});

describe('createEventSourceClient', () => {
  it('connects without a token in the URL and receives named and default events', () => {
    const { FakeEventSource, instances } = createFakeEventSource();
    const scheduler = createScheduler();
    const received = [];
    const client = createEventSourceClient({
      url: '/api/events',
      onEvent: event => received.push(event),
      EventSourceImpl: FakeEventSource,
      schedule: scheduler.schedule,
    });

    client.connect();

    assert.equal(instances.length, 1);
    assert.equal(instances[0].url, '/api/events');
    assert.ok(!instances[0].url.includes(TOKEN));

    instances[0].emit(frame(1, 'stage.started', { worker: 'builder' }), 'stage.started');
    instances[0].emit(frame(2, 'message', { note: 'plain' }));
    scheduler.flush();

    assert.deepEqual(received, [
      { seq: 1, type: 'stage.started', worker: 'builder' },
      { seq: 2, type: 'message', note: 'plain' },
    ]);
  });

  it('batches events into at most one scheduled callback per frame', () => {
    const { FakeEventSource, instances } = createFakeEventSource();
    const scheduler = createScheduler();
    const received = [];
    const client = createEventSourceClient({
      url: '/api/events',
      onEvent: event => received.push(event),
      EventSourceImpl: FakeEventSource,
      schedule: scheduler.schedule,
    });

    client.connect();
    const source = instances[0];
    source.emit(frame(1, 'message', { n: 1 }));
    source.emit(frame(2, 'message', { n: 2 }));
    source.emit(frame(3, 'message', { n: 3 }));

    assert.equal(scheduler.scheduled, 1);
    assert.equal(scheduler.pending, 1);
    assert.deepEqual(received, []);

    scheduler.flush();
    assert.deepEqual(
      received.map(event => event.n),
      [1, 2, 3],
    );

    source.emit(frame(4, 'message', { n: 4 }));
    assert.equal(scheduler.scheduled, 2);
    scheduler.flush();
    assert.deepEqual(
      received.map(event => event.n),
      [1, 2, 3, 4],
    );
  });

  it('deduplicates by numeric id and ignores out-of-order ids', () => {
    const { FakeEventSource, instances } = createFakeEventSource();
    const scheduler = createScheduler();
    const received = [];
    const client = createEventSourceClient({
      url: '/api/events',
      onEvent: event => received.push(event),
      EventSourceImpl: FakeEventSource,
      schedule: scheduler.schedule,
    });

    client.connect();
    const source = instances[0];
    source.emit(frame(5, 'message', { n: 5 }));
    source.emit(frame(3, 'message', { n: 3 }));
    source.emit(frame(5, 'message', { n: 5 }));
    source.emit(frame(6, 'message', { n: 6 }));
    scheduler.flush();

    assert.deepEqual(
      received.map(event => event.n),
      [5, 6],
    );
    assert.equal(client.lastEventId, 6);
  });

  it('ignores malformed, comment and id-less frames without scheduling', () => {
    const { FakeEventSource, instances } = createFakeEventSource();
    const scheduler = createScheduler();
    const received = [];
    const client = createEventSourceClient({
      url: '/api/events',
      onEvent: event => received.push(event),
      EventSourceImpl: FakeEventSource,
      schedule: scheduler.schedule,
    });

    client.connect();
    const source = instances[0];
    source.emit(': keep-alive\n\n');
    source.emit('');
    source.emit('data: not json\n\n');
    source.emit('id: nope\ndata: {"seq":1}\n\n');

    assert.equal(scheduler.scheduled, 0);
    assert.deepEqual(received, []);
    assert.equal(client.lastEventId, 0);
  });

  it('keeps the highest id across close and reconnect and skips replayed ids', () => {
    const { FakeEventSource, instances } = createFakeEventSource();
    const scheduler = createScheduler();
    const received = [];
    const client = createEventSourceClient({
      url: '/api/events',
      onEvent: event => received.push(event),
      EventSourceImpl: FakeEventSource,
      schedule: scheduler.schedule,
    });

    client.connect();
    instances[0].emit(frame(1, 'message', { n: 1 }));
    instances[0].emit(frame(3, 'message', { n: 3 }));
    scheduler.flush();

    assert.equal(client.lastEventId, 3);
    client.close();
    assert.equal(instances[0].closed, true);

    client.connect();
    assert.equal(instances.length, 2);
    instances[1].emit(frame(2, 'message', { n: 2 }));
    instances[1].emit(frame(3, 'message', { n: 3 }));
    instances[1].emit(frame(4, 'message', { n: 4 }));
    scheduler.flush();

    assert.deepEqual(
      received.map(event => event.n),
      [1, 3, 4],
    );
    assert.equal(client.lastEventId, 4);
  });

  it('does not deliver events queued before close', () => {
    const { FakeEventSource, instances } = createFakeEventSource();
    const scheduler = createScheduler();
    const received = [];
    const client = createEventSourceClient({
      url: '/api/events',
      onEvent: event => received.push(event),
      EventSourceImpl: FakeEventSource,
      schedule: scheduler.schedule,
    });

    client.connect();
    instances[0].emit(frame(1, 'message', { n: 1 }));
    client.close();
    scheduler.flush();

    assert.deepEqual(received, []);
  });
});
