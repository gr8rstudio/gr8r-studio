#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { loadFactoryConfig } from '../config/validate.js';
import { createEventLog } from '../orchestrator/events.js';
import { createFactory } from '../orchestrator/index.js';
import { createRunner } from '../runners/index.js';
import { createAuth } from './auth.js';
import { createApp } from './app.js';

const configRoot = path.resolve(fileURLToPath(new URL('../../factory', import.meta.url)));
const defaultStateDir = path.join(path.dirname(configRoot), 'state');

/** Build the app with one shared event log; useful for tests and the CLI entrypoint. */
export async function buildServer({
  config = loadFactoryConfig(configRoot),
  stateDir = defaultStateDir,
  token = process.env.FACTORY_API_TOKEN,
  webhookSecrets = {
    token: process.env.FACTORY_WEBHOOK_TOKEN || '',
    monitor: process.env.FACTORY_WEBHOOK_MONITOR_SECRET || '',
  },
  runner,
} = {}) {
  const activeRunner = runner || (await createRunner(config.agentDefaults.runner));
  const log = createEventLog(path.join(stateDir, 'events.ndjson'));
  const factory = createFactory({ config, stateDir, runner: activeRunner, log });
  const auth = createAuth({ token, webhookSecrets });
  const app = createApp({ factory, config, auth, log, webhookSecrets });
  return { app, factory, log, auth };
}

export async function main() {
  const generated = !process.env.FACTORY_API_TOKEN;
  const token = process.env.FACTORY_API_TOKEN || randomUUID();
  const { app, factory } = await buildServer({ token });
  if (generated) console.log(`Factory API token (dev only): ${token}`);

  const port = Number(process.env.FACTORY_PORT || 4317);
  const server = app.listen(port, '127.0.0.1', () => {
    console.log(`Factory API listening on http://127.0.0.1:${port}`);
  });

  const shutdown = async () => {
    factory.save();
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return server;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  await main();
}
