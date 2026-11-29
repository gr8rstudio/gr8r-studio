import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRunner, listRunners } from '../../server/runners/index.js';
import { createOpencodeRunner } from '../../server/runners/opencode.js';
import { createClaudeRunner } from '../../server/runners/claude.js';
import { createCodexRunner } from '../../server/runners/codex.js';
import { checkRunners, formatReport } from '../../server/runners/doctor.js';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const fixtureDir = path.join(repo, 'tests/fixtures/runners');
const read = name => fs.readFileSync(path.join(fixtureDir, name), 'utf8');
const stubProcess = stdout => async () => ({ stdout, stderr: '', exitCode: 0, durationMs: 12 });

describe('runner registry', () => {
  it('knows the three adapters', () => {
    assert.deepEqual(listRunners(), ['opencode', 'claude', 'codex']);
  });

  it('creates every adapter with the shared run contract', async () => {
    for (const name of listRunners()) {
      const runner = await createRunner(name);
      assert.equal(runner.name, name);
      assert.equal(typeof runner.run, 'function');
    }
  });

  it('rejects an unknown adapter with an actionable error', async () => {
    await assert.rejects(createRunner('nope'), /Unknown or unavailable runner: nope/);
  });
});

describe('adapter results', () => {
  const adapters = [
    ['opencode', createOpencodeRunner({ runProcess: stubProcess(read('opencode.json')) })],
    ['claude', createClaudeRunner({ processRunner: stubProcess(read('claude.json')) })],
    ['codex', createCodexRunner({ execute: stubProcess(read('codex.jsonl')) })],
  ];

  for (const [name, adapter] of adapters) {
    it(`${name} normalises fixture output into the shared shape`, async () => {
      const result = await adapter.run({ prompt: 'test stage', cwd: repo });
      assert.equal(result.exitCode, 0);
      assert.equal(typeof result.text, 'string');
      assert.ok(Array.isArray(result.events));
      assert.deepEqual(Object.keys(result.usage).sort(), ['cachedInputTokens', 'costUsd', 'inputTokens', 'outputTokens']);
    });
  }
});

describe('doctor', () => {
  it('reports unavailable adapters without throwing', async () => {
    const checks = await checkRunners({
      adapters: [{ name: 'fake', command: 'fake' }],
      run: async () => {
        throw new Error('not found');
      },
    });
    assert.match(formatReport(checks), /^fake: not installed$/);
  });

  it('exits non-zero when no adapter is installed', () => {
    const result = spawnSync(process.execPath, ['server/runners/doctor.js'], {
      cwd: repo,
      env: { ...process.env, PATH: '/nonexistent' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /not installed/);
  });
});
