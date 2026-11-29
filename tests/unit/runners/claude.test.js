import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createClaudeRunner } from '../../../server/runners/claude.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = name => fs.readFileSync(path.join(repo, 'tests/fixtures/runners', name), 'utf8');
const claudeFixture = () => fixture('claude.json');

const RESULT_KEYS = ['text', 'output', 'events', 'usage', 'sessionId', 'exitCode', 'durationMs'];
const USAGE_KEYS = ['cachedInputTokens', 'costUsd', 'inputTokens', 'outputTokens'];
const SCHEMA = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
// Structured stdout used whenever a test supplies --json-schema.
const STRUCTURED_STDOUT = JSON.stringify({ type: 'result', result: '{"name": "triage"}', usage: {} });
const FORBIDDEN_FLAGS = ['--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', 'bypassPermissions'];

/** Fake process runner: records argv/options and returns canned stdout, no real CLI is spawned. */
function fakeProcessRunner(stdout, overrides = {}) {
  const calls = [];
  const processRunner = async (argv, options) => {
    calls.push({ argv, options });
    return {
      stdout,
      stderr: '',
      exitCode: 0,
      durationMs: 8421,
      truncated: { stdout: false, stderr: false },
      ...overrides,
    };
  };
  return { calls, processRunner };
}

describe('createClaudeRunner', () => {
  it('uses print mode with JSON output and passes the prompt as one argv element', async () => {
    const { calls, processRunner } = fakeProcessRunner(claudeFixture());
    const runner = createClaudeRunner({ processRunner });
    const prompt = 'Do the thing; echo $(whoami)';

    await runner.run({ prompt, cwd: '/tmp/worktree', mode: 'write' });

    const { argv } = calls[0];
    assert.deepEqual(argv, ['claude', '-p', prompt, '--output-format', 'json']);
    assert.equal(argv[2], prompt, 'prompt with shell metacharacters stays a single argv element');
    assert.ok(!argv.some(arg => arg.includes('sh -c')));
  });

  it('adds --json-schema only when request.schema is present', async () => {
    const { calls, processRunner } = fakeProcessRunner(STRUCTURED_STDOUT);
    const runner = createClaudeRunner({ processRunner });
    const schema = SCHEMA;

    await runner.run({ prompt: 'x', mode: 'write', schema });
    const withSchema = calls[0].argv;
    assert.ok(withSchema.includes('--json-schema'));
    assert.equal(withSchema[withSchema.indexOf('--json-schema') + 1], JSON.stringify(schema));

    await runner.run({ prompt: 'x', mode: 'write' });
    const withoutSchema = calls[1].argv;
    assert.ok(!withoutSchema.includes('--json-schema'));
  });

  it('maps mode: read to restrictive tools and omits them in write mode', async () => {
    const { calls, processRunner } = fakeProcessRunner(claudeFixture());
    const runner = createClaudeRunner({ processRunner });

    await runner.run({ prompt: 'x', mode: 'read' });
    const readArgv = calls[0].argv;
    assert.ok(readArgv.includes('--tools'));
    assert.equal(readArgv[readArgv.indexOf('--tools') + 1], 'Read,Glob,Grep');

    await runner.run({ prompt: 'x', mode: 'write' });
    assert.ok(!calls[1].argv.includes('--tools'), 'write mode uses the default tools');
  });

  it('never includes a permission-bypass flag in any mode', async () => {
    const { calls, processRunner } = fakeProcessRunner(STRUCTURED_STDOUT);
    const runner = createClaudeRunner({ processRunner });
    const schema = SCHEMA;

    for (const mode of ['read', 'write']) {
      await runner.run({ prompt: 'x', mode, schema, model: 'm', agent: 'a' });
    }

    assert.equal(calls.length, 2);
    for (const { argv } of calls) {
      const joined = argv.join(' ');
      for (const flag of FORBIDDEN_FLAGS) {
        assert.ok(!joined.includes(flag), `argv must not contain ${flag}`);
      }
    }
  });

  it('forwards optional --model and --agent flags', async () => {
    const { calls, processRunner } = fakeProcessRunner(claudeFixture());
    const runner = createClaudeRunner({ processRunner });

    await runner.run({ prompt: 'x', mode: 'write', model: 'claude-sonnet-4-5', agent: 'builder' });

    assert.deepEqual(calls[0].argv, ['claude', '-p', 'x', '--output-format', 'json', '--model', 'claude-sonnet-4-5', '--agent', 'builder']);
  });

  it('normalises fixture stdout into the shared result shape', async () => {
    const { processRunner } = fakeProcessRunner(claudeFixture());
    const runner = createClaudeRunner({ processRunner });

    const result = await runner.run({ prompt: 'x', mode: 'write', cwd: '/tmp/worktree' });

    assert.deepEqual(Object.keys(result).sort(), [...RESULT_KEYS].sort());
    assert.equal(result.text, 'Triage stage implemented.');
    assert.equal(result.output, null, 'output is null without a schema');
    assert.deepEqual(result.usage, {
      inputTokens: 1200,
      outputTokens: 480,
      cachedInputTokens: 900,
      costUsd: 0.0184,
    });
    assert.deepEqual(Object.keys(result.usage).sort(), [...USAGE_KEYS].sort());
    assert.equal(result.sessionId, '6f1a2c3e-9b44-4a21-8f0d-2e7c5a1b9d33');
    assert.equal(result.exitCode, 0);
    assert.equal(result.durationMs, 8421);
    assert.ok(Array.isArray(result.events));
  });

  it('validates the result text against the schema into output', async () => {
    const schema = {
      type: 'object',
      properties: { name: { type: 'string' }, ok: { type: 'boolean' } },
      required: ['name'],
    };
    const rawResult = '```json\n{"name": "triage", "ok": true}\n```';
    const stdout = JSON.stringify({
      type: 'result',
      result: rawResult,
      usage: { input_tokens: 10, output_tokens: 5 },
      session_id: 's2',
    });
    const { processRunner } = fakeProcessRunner(stdout);
    const runner = createClaudeRunner({ processRunner });

    const result = await runner.run({ prompt: 'x', mode: 'write', schema });

    assert.deepEqual(result.output, { name: 'triage', ok: true });
    assert.equal(result.text, rawResult);
    assert.ok(result.usage.inputTokens === 10 && result.usage.outputTokens === 5);
  });

  it('validates a structured field on the JSON object when present', async () => {
    const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
    const stdout = JSON.stringify({
      type: 'result',
      result: 'Here you go.',
      structured: { name: 'triage' },
      usage: { input_tokens: 4 },
    });
    const { processRunner } = fakeProcessRunner(stdout);
    const runner = createClaudeRunner({ processRunner });

    const result = await runner.run({ prompt: 'x', mode: 'write', schema });

    assert.deepEqual(result.output, { name: 'triage' });
  });

  it('throws StructuredOutputError on invalid structured output and returns no partial result', async () => {
    const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
    const stdout = JSON.stringify({ type: 'result', result: '{"name": 42}' });
    const { processRunner } = fakeProcessRunner(stdout);
    const runner = createClaudeRunner({ processRunner });

    await assert.rejects(runner.run({ prompt: 'x', mode: 'write', schema }), /Invalid structured output/);
  });

  it('forwards process options to the process runner', async () => {
    const { calls, processRunner } = fakeProcessRunner(claudeFixture());
    const runner = createClaudeRunner({ processRunner });
    const controller = new AbortController();
    const onEvent = () => {};

    await runner.run({
      prompt: 'x',
      mode: 'write',
      cwd: '/w',
      timeoutMs: 1234,
      signal: controller.signal,
      onEvent,
    });

    const { options } = calls[0];
    assert.equal(options.cwd, '/w');
    assert.equal(options.timeoutMs, 1234);
    assert.equal(options.signal, controller.signal);
    assert.equal(options.onEvent, onEvent);
  });
});
