/** SSE client: frame parsing, numeric seq dedupe, and one batched callback per frame.
 * No DOM access at module load; EventSource and the scheduler are injectable. */

/** Event types the factory server emits. Extra types can be supplied by the caller. */
const DEFAULT_EVENT_TYPES = [
  'message',
  'run.created',
  'run.updated',
  'stage.started',
  'stage.finished',
  'gate.opened',
  'gate.answered',
  'run.done',
  'run.failed',
  'run.cancelled',
  'webhook.received',
];

/** Parse one SSE block into { id, event, data }. Comments and data-less blocks return null.
 * Data is JSON-parsed when possible; otherwise the raw text is kept. */
export function parseSseBlock(text) {
  if (typeof text !== 'string' || !text.trim()) return null;

  let id = null;
  let event = null;
  const dataLines = [];

  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'id') id = value;
    else if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
  }

  if (!dataLines.length) return null;
  const raw = dataLines.join('\n');
  let data = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    // Plain-text data is still a valid SSE frame.
  }
  return { id, event, data };
}

/** Create an EventSource client that dedupes by numeric id and batches onEvent calls.
 * The URL is used verbatim: the auth token travels in a cookie, never in the URL. */
export function createEventSourceClient({
  url,
  onEvent,
  EventSourceImpl = globalThis.EventSource,
  schedule = callback => requestAnimationFrame(callback),
  eventTypes = DEFAULT_EVENT_TYPES,
} = {}) {
  let source = null;
  let lastId = 0;
  let queue = [];
  let scheduled = false;
  const seen = new Set();

  function flush() {
    scheduled = false;
    if (!queue.length) return;
    const batch = queue;
    queue = [];
    for (const payload of batch) onEvent(payload);
  }

  function receive(raw) {
    const parsed = parseSseBlock(raw);
    if (!parsed) return;
    const seq = Number(parsed.id);
    if (!Number.isSafeInteger(seq) || seq <= 0 || seq <= lastId || seen.has(seq)) return;

    seen.add(seq);
    lastId = seq;
    queue.push(parsed.data);
    if (!scheduled) {
      scheduled = true;
      schedule(flush);
    }
  }

  function handleMessage(message) {
    if (typeof message?.data === 'string') receive(message.data);
  }

  return {
    connect() {
      if (source) return source;
      source = new EventSourceImpl(url);
      if (typeof source.addEventListener === 'function') {
        for (const type of eventTypes) source.addEventListener(type, handleMessage);
      } else {
        source.onmessage = handleMessage;
      }
      return source;
    },

    close() {
      if (!source) return;
      source.close();
      source = null;
      queue = [];
    },

    get lastEventId() {
      return lastId;
    },
  };
}
