#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import { ConfigError, loadFactoryConfig } from './validate.js';

const args = process.argv.slice(2);
const flag = args.indexOf('--config');
const given = flag >= 0 ? args[flag + 1] : null;
if (!given) {
  console.error('usage: node server/config/cli.js --config <factory-dir|factory.yaml>');
  process.exit(2);
}

const target = path.resolve(given);
const root = fs.existsSync(target) && fs.statSync(target).isFile() ? path.dirname(target) : target;
try {
  const model = loadFactoryConfig(root);
  console.log(`OK ${model.name}: ${Object.keys(model.stages).length} stages`);
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : error.message);
  process.exit(error instanceof ConfigError ? 1 : 2);
}
