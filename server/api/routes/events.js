import { Router } from 'express';

import { backfill, formatEventBlock, formatFrame, formatKeepAlive, parseLastEventId } from '../sse.js';

const KEEP_ALIVE_MS = 15_000;

/** Streaming endpoint: replay newer events, then forward live ones from the factory. */
export function createEventsRouter({ factory, log, requireToken }) {
  const router = Router();
  router.use(requireToken);

  router.get('/', (req, res) => {
    const header = req.headers['last-event-id'];
    const lastSeq = header === undefined ? null : parseLastEventId(header);
    if (header !== undefined && lastSeq === null) {
      return res.status(400).json({
        error: {
          code: 'invalid_last_event_id',
          message: 'Last-Event-ID must be a positive integer',
        },
      });
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const source = log ?? factory;
    const read = source?.read;
    const events = typeof read === 'function' ? read.call(source) : [];
    const replay = backfill(events, lastSeq);
    if (replay.length) res.write(formatEventBlock(replay));

    const unsubscribe = factory.subscribe(event => res.write(formatFrame(event)));
    const keepAlive = setInterval(() => res.write(formatKeepAlive()), KEEP_ALIVE_MS);
    keepAlive.unref?.();

    const cleanup = () => {
      clearInterval(keepAlive);
      unsubscribe();
    };
    res.once('close', cleanup);
    return undefined;
  });

  return router;
}
