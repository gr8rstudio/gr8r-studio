import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeUsage, normalizeEvents, normalizeResult } from '../../../server/runners/normalize.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = name => fs.readFileSync(path.join(repo, 'tests/fixtures/runners', name), 'utf8');
const claudeRaw = () => JSON.parse(fixture('claude.json'));
const opencodeRaw = () => JSON.parse(fixture('opencode.json'));
const codexLines = () => fixture('codex.jsonl').trim().split('\n');

const USAGE_KEYS = ['cachedInputTokens', 'costUsd', 'inputTokens', 'outputTokens'];

describe('normalizeUsage', () => {
  it('maps Claude snake_case usage and the reported total cost', () => {
    assert.deepEqual(normalizeUsage(claudeRaw(), 'claude'), {
      inputTokens: 1200,
      outputTokens: 480,
      cachedInputTokens: 900,
      costUsd: 0.0184,
    });
  });

  it('maps Codex turn.completed usage from JSONL and leaves the unreported cost null', () => {
    assert.deepEqual(normalizeUsage(fixture('codex.jsonl'), 'codex'), {
      inputTokens: 1580,
      outputTokens: 320,
      cachedInputTokens: 640,
      costUsd: null,
    });
  });

  it('maps the representative OpenCode token shape', () => {
    // The OpenCode --format json shape is representative only; verify it against a real run.
    assert.deepEqual(normalizeUsage(opencodeRaw(), 'opencode'), {
      inputTokens: 1500,
      outputTokens: 420,
      cachedInputTokens: 640,
      costUsd: 0.0125,
    });
  });

  it('returns costUsd null when the CLI does not report a cost', () => {
    const missing = claudeRaw();
    delete missing.total_cost_usd;
    assert.equal(normalizeUsage(missing, 'claude').costUsd, null);
    assert.equal(normalizeUsage(fixture('codex.jsonl'), 'codex').costUsd, null);
  });

  it('never invents a price from token counts', () => {
    const usage = normalizeUsage({ usage: { input_tokens: 1000, output_tokens: 1000 } }, 'claude');
    assert.equal(usage.costUsd, null);
  });

  it('uses zero for missing or non-numeric token counts', () => {
    assert.deepEqual(normalizeUsage({ usage: { input_tokens: '50', output_tokens: null } }, 'claude'), {
      inputTokens: 0,
      outputTokens: 0,
      cachedInputTokens: 0,
      costUsd: null,
    });
  });

  it('always returns exactly the four canonical keys', () => {
    for (const source of ['opencode', 'claude', 'codex', 'unknown']) {
      assert.deepEqual(Object.keys(normalizeUsage(null, source)).sort(), USAGE_KEYS);
    }
  });
});

describe('normalizeEvents', () => {
  it('parses Codex JSONL into the common event shape', () => {
    const events = normalizeEvents(codexLines(), 'codex');
    assert.deepEqual(
      events.map(event => event.type),
      ['thread.started', 'item.completed', 'turn.completed'],
    );
    assert.equal(events[0].at, null);
    assert.equal(events[1].data.item.text, 'Triage stage implemented.');
    assert.equal(events[2].data.usage.input_tokens, 1580);
  });

  it('skips malformed lines with a warning-shaped event instead of throwing', () => {
    const events = normalizeEvents(['{not json', ...codexLines(), '42', ''], 'codex');
    const warnings = events.filter(event => event.type === 'warning');
    assert.equal(warnings.length, 2);
    assert.equal(warnings[0].data.line, 0);
    assert.equal(warnings[0].data.raw, '{not json');
    assert.match(warnings[0].data.message, /malformed/);
    assert.equal(events.filter(event => event.type !== 'warning').length, 3);
  });

  it('accepts a raw JSONL string and preserves a reported timestamp', () => {
    const events = normalizeEvents('{"type":"x","timestamp":123,"foo":"bar"}', 'claude');
    assert.deepEqual(events, [{ type: 'x', at: 123, data: { foo: 'bar' } }]);
  });

  it('returns an empty array for empty input', () => {
    assert.deepEqual(normalizeEvents([], 'codex'), []);
  });
});

describe('normalizeResult', () => {
  it('fills every field with a safe default', () => {
    assert.deepEqual(normalizeResult(), {
      text: '',
      output: null,
      events: [],
      usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, costUsd: null },
      sessionId: null,
      exitCode: null,
      durationMs: 0,
    });
  });

  it('preserves provided fields and sanitizes a partial usage', () => {
    const events = [{ type: 'x', at: null, data: {} }];
    assert.deepEqual(
      normalizeResult({
        text: 'hi',
        output: { ok: true },
        events,
        usage: { inputTokens: 7 },
        sessionId: 's1',
        exitCode: 0,
        durationMs: 12,
      }),
      {
        text: 'hi',
        output: { ok: true },
        events,
        usage: { inputTokens: 7, outputTokens: 0, cachedInputTokens: 0, costUsd: null },
        sessionId: 's1',
        exitCode: 0,
        durationMs: 12,
      },
    );
  });
});
