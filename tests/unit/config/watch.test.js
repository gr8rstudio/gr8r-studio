import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { watchConfig } from '../../../server/config/watch.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = path.join(repo, 'tests/fixtures/config/valid');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('watchConfig', () => {
  it('emits one event for a burst of writes', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-watch-'));
    fs.cpSync(fixture, root, { recursive: true });
    const changes = [];
    const watcher = watchConfig(root, () => changes.push(Date.now()), { delay: 40 });
    try {
      const file = path.join(root, 'factory.yaml');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8'));
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8'));
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8'));
      await wait(180);
      assert.equal(changes.length, 1);
    } finally {
      watcher.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('factory config CLI', () => {
  it('exits 0 for a valid config directory', () => {
    const result = spawnSync(process.execPath, ['server/config/cli.js', '--config', fixture], {
      cwd: repo,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Fixture Factory/);
  });

  it('exits non-zero with the field for an invalid config', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-cli-'));
    fs.cpSync(fixture, root, { recursive: true });
    const file = path.join(root, 'factory.yaml');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('start: handoff', 'start: ghost'));
    try {
      const result = spawnSync(process.execPath, ['server/config/cli.js', '--config', root], {
        cwd: repo,
        encoding: 'utf8',
      });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /blueprint\.start/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
