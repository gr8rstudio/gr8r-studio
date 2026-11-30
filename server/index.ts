import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { closeDatabase, databaseConfigured, pool } from '../src/db/index.js';
import { api } from './routes.js';
import { startWorkers, stopWorkers } from '../src/workers/scheduler.js';

const app = new Hono();
app.route('/api', api);

if (process.env.NODE_ENV === 'production') {
  const credentialKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!credentialKey || credentialKey.length < 32 || credentialKey.startsWith('replace-')) {
    throw new Error('Set CREDENTIAL_ENCRYPTION_KEY to a private value of at least 32 characters in production.');
  }
  app.use('/*', serveStatic({ root: './dist' }));
  app.get('*', serveStatic({ root: './dist', path: 'index.html' }));
}

const port = Number(process.env.API_PORT || process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}

if (databaseConfigured()) {
  await pool.query('select 1');
  await startWorkers();
  console.info('[api] PostgreSQL connection is ready.');
} else {
  console.warn('[api] DATABASE_URL is not set; only the local preview can be used.');
}

const server = serve({ fetch: app.fetch, port }, info => {
  console.info(`[api] listening at http://localhost:${info.port}`);
});

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.info(`[api] received ${signal}; shutting down.`);
  await stopWorkers();
  server.close();
  await closeDatabase();
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
