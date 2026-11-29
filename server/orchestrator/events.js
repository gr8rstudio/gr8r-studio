import fs from 'node:fs';
import path from 'node:path';

const SCHEMA_VERSION = 1;

function readExisting(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap(line => {
      try {
        const event = JSON.parse(line);
        return event && typeof event === 'object' && Number.isInteger(event.seq) ? [event] : [];
      } catch {
        return [];
      }
    });
}

/**
 * Append-only NDJSON event log with monotonic sequence numbers.
 * The orchestrator is the single writer; subscribers are notified synchronously.
 */
export function createEventLog(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const events = readExisting(file);
  let lastSeq = events.reduce((max, event) => Math.max(max, event.seq), 0);
  const subscribers = new Set();

  return {
    get lastSeq() {
      return lastSeq;
    },
    append({ runId = null, stageId = null, type, data = {} }) {
      if (typeof type !== 'string' || !type) {
        throw new TypeError('event type must be a non-empty string');
      }
      const event = {
        schemaVersion: SCHEMA_VERSION,
        seq: ++lastSeq,
        at: Date.now(),
        runId,
        stageId,
        type,
        data,
      };
      fs.appendFileSync(file, `${JSON.stringify(event)}\n`);
      events.push(event);
      for (const notify of subscribers) notify(event);
      return event;
    },
    read() {
      return [...events];
    },
    subscribe(notify) {
      subscribers.add(notify);
      return () => subscribers.delete(notify);
    },
  };
}
