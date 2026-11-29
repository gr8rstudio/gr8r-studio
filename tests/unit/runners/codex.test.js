import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createCodexRunner } from '../../../server/runners/codex.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const fixturePath = path.join(repo, 'tests/fixtures/runners/codex.jsonl');
const fixtureText = () => fs.readFileSync(fixturePath, 'utf8');

const schema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    status: { type: 'string', enum: ['done', 'blocked'] },
  },
  required: ['summary', 'status'],
};

const request = overrides => ({ prompt: 'Run the triage stage', cwd: repo, mode: 'write', ...overrides });

// A stub stands in for runProcess: no Codex binary is needed, and the full argv is inspectable.
function recorder({ stdout = '', exitCode = 0, durationMs = 33, onCall } = {}) {
  const calls = [];
  const execute = async (argv, options) => {
    calls.push({ argv, options });
    if (onCall) onCall(argv, options);
    return { stdout, stderr: '', exitCode, durationMs, truncated: { stdout: false, stderr: false } };
  };
  return { execute, calls };
}

describe('createCodexRunner', () => {
  it('uses codex exec --json with the prompt as one argv element and a write sandbox', async () => {
    const { execute, calls } = recorder();
    const runner = createCodexRunner({ execute });
    const prompt = 'Do "triage" | stage && more';
    await runner.run(request({ prompt }));

    assert.equal(runner.name, 'codex');
    const { argv, options } = calls[0];
    assert.equal(argv[0], 'codex');
    assert.equal(argv[1], 'exec');
    assert.equal(argv[2], prompt);
    assert.ok(argv.includes('--json'));
    assert.deepEqual(argv.slice(-2), ['--sandbox', 'workspace-write']);
    assert.ok(!argv.includes('--output-schema'));
    assert.ok(!argv.includes('-o'));
    assert.equal(options.cwd, repo);
    assert.equal(typeof options.onEvent, 'undefined');
  });

  it('leaves the default read-only sandbox in read mode and never uses a bypass flag', async () => {
    const { execute, calls } = recorder();
    await createCodexRunner({ execute }).run(request({ mode: 'read' }));

    const argv = calls[0].argv;
    assert.ok(!argv.includes('--sandbox'));
    assert.ok(!argv.includes('workspace-write'));
    const joined = argv.join(' ');
    assert.equal(joined.includes('danger-full-access'), false);
    assert.equal(joined.includes('--full-auto'), false);
    assert.equal(joined.includes('--dangerously-bypass-approvals-and-sandbox'), false);
  });

  it('normalises the real JSONL fixture into the shared result shape', async () => {
    const { execute } = recorder({ stdout: fixtureText(), exitCode: 0, durationMs: 33 });
    const result = await createCodexRunner({ execute }).run(request());

    assert.deepEqual(Object.keys(result).sort(), ['durationMs', 'events', 'exitCode', 'output', 'sessionId', 'text', 'usage']);
    assert.equal(result.text, 'Triage stage implemented.');
    assert.equal(result.output, null);
    assert.deepEqual(
      result.events.map(event => event.type),
      ['thread.started', 'item.completed', 'turn.completed'],
    );
    assert.equal(result.events[1].data.item.text, 'Triage stage implemented.');
    assert.deepEqual(result.usage, { inputTokens: 1580, outputTokens: 320, cachedInputTokens: 640, costUsd: null });
    assert.equal(result.sessionId, '0199b4f2-9d2b-7c21-b0a8-1f2e3d4c5b67');
    assert.equal(result.exitCode, 0);
    assert.equal(result.durationMs, 33);
  });

  it('writes a schema temp file, parses the last message and cleans up the temp directory', async () => {
    let tempDir;
    let outputPath;
    const { execute, calls } = recorder({
      stdout: fixtureText(),
      onCall(argv) {
        const schemaPath = argv[argv.indexOf('--output-schema') + 1];
        outputPath = argv[argv.indexOf('-o') + 1];
        tempDir = path.dirname(schemaPath);
        assert.deepEqual(JSON.parse(fs.readFileSync(schemaPath, 'utf8')), schema);
        assert.equal(path.dirname(outputPath), tempDir);
        assert.match(tempDir, /factory-codex-/);
        fs.writeFileSync(outputPath, JSON.stringify({ summary: 'Triage done', status: 'done' }));
      },
    });

    const result = await createCodexRunner({ execute }).run(request({ schema }));
    const argv = calls[0].argv;
    assert.ok(argv.includes('--output-schema'));
    assert.ok(argv.includes('-o'));
    assert.deepEqual(result.output, { summary: 'Triage done', status: 'done' });
    assert.equal(result.text, JSON.stringify({ summary: 'Triage done', status: 'done' }));
    assert.equal(fs.existsSync(tempDir), false);
    assert.equal(fs.existsSync(outputPath), false);
  });

  it('cleans up the temp directory even when the structured output fails validation', async () => {
    let tempDir;
    const { execute } = recorder({
      stdout: fixtureText(),
      onCall(argv) {
        tempDir = path.dirname(argv[argv.indexOf('--output-schema') + 1]);
        fs.writeFileSync(argv[argv.indexOf('-o') + 1], JSON.stringify({ summary: 'no status' }));
      },
    });

    await assert.rejects(createCodexRunner({ execute }).run(request({ schema })), /missing required field "status"/);
    assert.equal(fs.existsSync(tempDir), false);
  });

  it('streams normalised stdout events to onEvent and ignores stderr lines', async () => {
    const seen = [];
    const { execute } = recorder({
      stdout: fixtureText(),
      onCall(argv, options) {
        for (const line of fixtureText().trim().split('\n')) options.onEvent(line, 'stdout');
        options.onEvent('not json at all', 'stderr');
      },
    });

    await createCodexRunner({ execute }).run(request({ onEvent: event => seen.push(event) }));
    assert.deepEqual(
      seen.map(event => event.type),
      ['thread.started', 'item.completed', 'turn.completed'],
    );
    assert.equal(seen[0].data.thread_id, '0199b4f2-9d2b-7c21-b0a8-1f2e3d4c5b67');
  });

  it('keeps a non-zero exit code in the shared result', async () => {
    const { execute } = recorder({ stdout: fixtureText(), exitCode: 2 });
    const result = await createCodexRunner({ execute }).run(request());
    assert.equal(result.exitCode, 2);
    assert.deepEqual(result.usage, { inputTokens: 1580, outputTokens: 320, cachedInputTokens: 640, costUsd: null });
  });
});
