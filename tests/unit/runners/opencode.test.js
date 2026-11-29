import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkRunners, formatReport } from '../../../server/runners/doctor.js';
import { createRunner, listRunners } from '../../../server/runners/index.js';
import { runProcess } from '../../../server/runners/process.js';
import { StructuredOutputError } from '../../../server/runners/structured.js';
import { createOpencodeRunner } from '../../../server/runners/opencode.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = name => fs.readFileSync(path.join(repo, 'tests/fixtures/runners', name), 'utf8');

/** Stub the process boundary so argv is observable without a real `opencode` binary. */
function stubProcess({ stdout = fixture('opencode.json'), stderr = '', exitCode = 0, durationMs = 12 } = {}) {
  const calls = [];
  const runProcessStub = async (argv, options) => {
    calls.push({ argv, options });
    return { stdout, stderr, exitCode, durationMs, truncated: { stdout: false, stderr: false } };
  };
  return { runProcessStub, calls };
}

function makeFakeBin(commands, t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-doctor-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const command of commands) {
    fs.writeFileSync(path.join(dir, command), `#!${process.execPath}\nprocess.stdout.write('${command}/1.2.3\\n');\n`, { mode: 0o755 });
  }
  return dir;
}

describe('createOpencodeRunner argv', () => {
  it('builds the read-mode argv with --format json and no permission bypass', async () => {
    const { runProcessStub, calls } = stubProcess();
    const prompt = 'sum $(whoami) && echo "x"';
    const result = await createOpencodeRunner({ runProcess: runProcessStub }).run({ prompt, cwd: '/tmp/worktree', mode: 'read' });

    assert.equal(result.exitCode, 0);
    assert.deepEqual(calls[0].argv, ['opencode', 'run', '--format', 'json', '--standalone', prompt]);
    assert.equal(calls[0].options.cwd, '/tmp/worktree');
    assert.ok(!calls[0].argv.includes('--auto'));
  });

  it('passes the prompt as one argv element, never a shell string', async () => {
    const { runProcessStub, calls } = stubProcess();
    const prompt = 'fix `whoami`; rm -rf /tmp/nope && echo "done"';
    await createOpencodeRunner({ runProcess: runProcessStub }).run({ prompt, mode: 'read' });

    const { argv } = calls[0];
    assert.equal(argv.filter(arg => arg === prompt).length, 1);
    assert.equal(argv.at(-1), prompt);
    assert.ok(!argv.some(arg => arg === 'sh' || arg === 'bash' || arg === '-c'));
    assert.ok(!argv.some(arg => arg.includes('--dangerously-skip-permissions')));
  });

  it('adds optional model and session flags but no adapter-specific agent', async () => {
    const { runProcessStub, calls } = stubProcess();
    await createOpencodeRunner({ runProcess: runProcessStub }).run({
      prompt: 'hello',
      mode: 'read',
      model: 'opencode-go/hy4-flash-free',
      agent: 'builder',
      session: 'ses_existing',
    });

    assert.deepEqual(calls[0].argv, [
      'opencode',
      'run',
      '--format',
      'json',
      '--standalone',
      '--model',
      'opencode-go/hy4-flash-free',
      '--session',
      'ses_existing',
      'hello',
    ]);
  });

  it('adds --auto only in write mode', async () => {
    const read = stubProcess();
    await createOpencodeRunner({ runProcess: read.runProcessStub }).run({ prompt: 'p', mode: 'read' });
    const write = stubProcess();
    await createOpencodeRunner({ runProcess: write.runProcessStub }).run({ prompt: 'p', mode: 'write' });

    assert.ok(!read.calls[0].argv.includes('--auto'));
    assert.deepEqual(write.calls[0].argv, ['opencode', 'run', '--format', 'json', '--standalone', '--auto', 'p']);
  });
});

describe('createOpencodeRunner output', () => {
  it('normalises fixture output into the shared result shape', async () => {
    const { runProcessStub } = stubProcess();
    const result = await createOpencodeRunner({ runProcess: runProcessStub }).run({ prompt: 'p', mode: 'read' });

    assert.deepEqual(result, {
      text: 'Triage stage implemented.',
      output: null,
      events: [{ type: 'text', at: null, data: { text: 'Triage stage implemented.' } }],
      usage: { inputTokens: 1500, outputTokens: 420, cachedInputTokens: 640, costUsd: 0.0125 },
      sessionId: 'ses_01J9Z8Y7X6W5V4U3T2S1R0Q9P8',
      exitCode: 0,
      durationMs: 12,
    });
  });

  it('validates structured output when a schema is supplied', async () => {
    const raw = JSON.parse(fixture('opencode.json'));
    raw.parts[0].text = '```json\n{"status":"done","score":3}\n```';
    const schema = {
      type: 'object',
      properties: { status: { type: 'string' }, score: { type: 'integer' } },
      required: ['status'],
    };
    const { runProcessStub } = stubProcess({ stdout: JSON.stringify(raw) });
    const result = await createOpencodeRunner({ runProcess: runProcessStub }).run({ prompt: 'p', mode: 'read', schema });

    assert.deepEqual(result.output, { status: 'done', score: 3 });
  });

  it('rejects invalid structured output without returning a partial result', async () => {
    const raw = JSON.parse(fixture('opencode.json'));
    raw.parts[0].text = '```json\n{"score":"not-an-integer"}\n```';
    const { runProcessStub } = stubProcess({ stdout: JSON.stringify(raw) });
    const schema = { type: 'object', properties: { status: { type: 'string' }, score: { type: 'integer' } }, required: ['status'] };

    await assert.rejects(
      createOpencodeRunner({ runProcess: runProcessStub }).run({ prompt: 'p', mode: 'read', schema }),
      error => error instanceof StructuredOutputError && /missing required field "status"/.test(error.message),
    );
  });

  it('throws a clear error when the CLI emits malformed JSON', async () => {
    const { runProcessStub } = stubProcess({ stdout: 'this is not json' });
    await assert.rejects(createOpencodeRunner({ runProcess: runProcessStub }).run({ prompt: 'p', mode: 'read' }), /invalid JSON output/);
  });

  it('keeps a non-zero exit code in the result instead of throwing', async () => {
    const { runProcessStub } = stubProcess({ stdout: '', stderr: 'boom', exitCode: 2 });
    const result = await createOpencodeRunner({ runProcess: runProcessStub }).run({ prompt: 'p', mode: 'read' });

    assert.equal(result.exitCode, 2);
    assert.equal(result.text, '');
  });

  it('sends normalised events to the streaming callback', async () => {
    const events = [];
    const { runProcessStub } = stubProcess();
    const result = await createOpencodeRunner({ runProcess: runProcessStub }).run({
      prompt: 'p',
      mode: 'read',
      onEvent: event => events.push(event),
    });

    assert.deepEqual(events, result.events);
  });
});

describe('runner registry', () => {
  it('lists all three adapter names', () => {
    assert.deepEqual([...listRunners()].sort(), ['claude', 'codex', 'opencode']);
  });

  it('creates an opencode adapter with the shared run() shape', async () => {
    const runner = await createRunner('opencode');
    assert.equal(runner.name, 'opencode');
    assert.equal(typeof runner.run, 'function');
  });

  it('throws a clear error for an unknown runner', async () => {
    await assert.rejects(createRunner('nope'), /Unknown or unavailable runner: nope/);
  });
});

describe('doctor', () => {
  it('checks every adapter with --version only and reports availability', async () => {
    const seen = [];
    const run = async argv => {
      seen.push(argv);
      return { stdout: `${argv[0]} version 1.2.3\n`, stderr: '', exitCode: 0, durationMs: 5, truncated: { stdout: false, stderr: false } };
    };

    const checks = await checkRunners({ run });
    assert.deepEqual(seen, [
      ['opencode', '--version'],
      ['claude', '--version'],
      ['codex', '--version'],
    ]);
    assert.deepEqual(checks, [
      { name: 'opencode', available: true, version: '1.2.3' },
      { name: 'claude', available: true, version: '1.2.3' },
      { name: 'codex', available: true, version: '1.2.3' },
    ]);
  });

  it('marks an adapter unavailable when its version check fails', async () => {
    const run = async argv => {
      if (argv[0] === 'claude') throw new Error('spawn claude ENOENT');
      return { stdout: 'opencode/1.2.3', stderr: '', exitCode: 0, durationMs: 5, truncated: { stdout: false, stderr: false } };
    };
    const checks = await checkRunners({ run });
    assert.deepEqual(
      checks.find(check => check.name === 'claude'),
      { name: 'claude', available: false, version: null },
    );
  });

  it('formats a readable report with versions and missing-adapter labels', () => {
    const report = formatReport([
      { name: 'opencode', available: true, version: '1.2.3' },
      { name: 'claude', available: false, version: null },
    ]);
    assert.match(report, /opencode: available \(1\.2\.3\)/);
    assert.match(report, /claude: not installed/);
  });

  it('exits zero when a fake CLI is installed and prints its version', async t => {
    const bin = makeFakeBin(['opencode'], t);
    const result = await runProcess([process.execPath, path.join(repo, 'server/runners/doctor.js')], {
      cwd: repo,
      env: { PATH: bin },
    });

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /opencode: available/);
    assert.match(result.stdout, /1\.2\.3/);
    assert.match(result.stdout, /claude: not installed/);
    assert.doesNotMatch(result.stdout, /opencode run/);
  });

  it('exits non-zero when no adapter is installed', async t => {
    const bin = makeFakeBin([], t);
    const result = await runProcess([process.execPath, path.join(repo, 'server/runners/doctor.js')], {
      cwd: repo,
      env: { PATH: bin },
    });

    assert.equal(result.exitCode, 1);
    assert.match(result.stdout, /opencode: not installed/);
    assert.match(result.stdout, /claude: not installed/);
    assert.match(result.stdout, /codex: not installed/);
  });
});
