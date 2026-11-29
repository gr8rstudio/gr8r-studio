import express from 'express';

import { createEventsRouter } from './routes/events.js';
import { createRunsRouter } from './routes/runs.js';
import { createWebhooksRouter } from './routes/webhooks.js';

/** Build the local HTTP app. All state-changing routes go through token auth. */
export function createApp({ factory, config, auth, log, webhookSecrets }) {
  const app = express();
  app.disable('x-powered-by');

  // Webhooks need the raw body for HMAC, so mount them before the JSON parser.
  if (log && webhookSecrets) {
    app.use('/api/webhooks', createWebhooksRouter({ factory, log, auth, webhookSecrets }));
  }
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (req, res) => res.json({ ok: true, config: config.name }));

  app.get('/api/blueprint', auth.requireToken, (req, res) =>
    res.json({
      name: config.name,
      start: config.start,
      stages: Object.entries(config.stages).map(([id, stage]) => ({
        id,
        worker: stage.worker,
        prompt: stage.prompt,
        transitions: stage.transitions,
      })),
    }),
  );

  app.use('/api/runs', createRunsRouter({ factory, requireToken: auth.requireToken }));
  app.use('/api/events', createEventsRouter({ factory, log, requireToken: auth.requireToken }));

  app.use((err, req, res, next) => {
    void next; // Express 5 requires the four-argument error-handler signature.
    const tooLarge = err?.type === 'entity.too.large';
    const status = tooLarge ? 413 : 400;
    return res.status(status).json({
      error: {
        code: tooLarge ? 'too_large' : 'invalid_json',
        message: tooLarge ? 'request body exceeds 1 MB' : 'malformed JSON body',
      },
    });
  });

  return app;
}
