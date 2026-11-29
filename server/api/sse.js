/** Last-Event-ID is untrusted text: accept only a positive decimal integer. */
const DECIMAL = /^\d+$/;

/** Format one event-log record as a complete SSE frame (fields + blank line). */
export function formatFrame(event) {
  const data = JSON.stringify(event)
    .split('\n')
    .map(line => `data: ${line}`)
    .join('\n');
  return `id: ${event.seq}\nevent: ${event.type}\n${data}\n\n`;
}

/** SSE comment line used to keep idle connections from timing out. */
export function formatKeepAlive() {
  return ': keep-alive\n\n';
}

/** Parse a header value into a positive sequence number, or null if invalid. */
export function parseLastEventId(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) return null;
  const seq = Number(trimmed);
  return Number.isSafeInteger(seq) && seq > 0 ? seq : null;
}

/** Select events strictly newer than lastSeq; an invalid lastSeq replays all. */
export function backfill(events, lastSeq) {
  const seq = parseLastEventId(lastSeq);
  if (seq === null) return [...events];
  return events.filter(event => event.seq > seq);
}

/** Concatenate frames into a single block for replay on reconnection. */
export function formatEventBlock(events) {
  return events.map(formatFrame).join('');
}
