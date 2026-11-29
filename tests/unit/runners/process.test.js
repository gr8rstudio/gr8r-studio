import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runProcess } from '../../../server/runners/process.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = path.join(repo, 'tests/fixtures/runners/long-running.mjs');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('runProcess', () => {
  it('spawns an argv array and returns the exit code and output', async () => {
    const result = await runProcess([process.execPath, '-e', 'console.log("hello")'], { cwd: repo });
    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /hello/);
  });

  it('truncates output beyond the byte limit with a marker', async () => {
    const result = await runProcess([process.execPath, '-e', 'process.stdout.write("x".repeat(2000))'], { cwd: repo, maxOutputBytes: 100 });
    assert.equal(result.truncated.stdout, true);
    assert.match(result.stdout, /truncated/);
    assert.ok(result.stdout.length < 2000);
  });

  it('kills the whole process group on timeout', async () => {
    const pidFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'factory-proc-')), 'child.pid');
    await assert.rejects(
      runProcess([process.execPath, fixture], {
        cwd: repo,
        timeoutMs: 400,
        env: { FACTORY_TEST_PID_FILE: pidFile },
      }),
      /timed out/,
    );
    await wait(150);
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    assert.throws(() => process.kill(pid, 0), /ESRCH/);
  });

  it('kills the process group on abort', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    await assert.rejects(runProcess([process.execPath, fixture], { cwd: repo, signal: controller.signal }), /aborted/);
  });
});
