import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createOpencodeRunner } from '../../../server/runners/opencode.js';

const stdout = [
  '{"type":"step_start","timestamp":1,"sessionID":"ses_real","part":{"type":"step-start"}}',
  '{"type":"text","timestamp":2,"sessionID":"ses_real","part":{"type":"text","text":"```json\\n{\\"goal\\":\\"change\\",\\"issue\\":\\"none\\",\\"complexity\\":\\"S\\",\\"specNeeded\\":false}\\n```"}}',
  '{"type":"step_finish","timestamp":3,"sessionID":"ses_real","part":{"type":"step-finish","cost":0,"tokens":{"input":12856,"output":25,"reasoning":474,"cache":{"read":3072,"write":0}}}}',
].join('\n');

describe('opencode adapter with real JSONL output', () => {
  it('collects text parts and normalises token usage', async () => {
    const runner = createOpencodeRunner({ runProcess: async () => ({ stdout, stderr: '', exitCode: 0, durationMs: 10 }) });
    const result = await runner.run({
      prompt: 'triage',
      schema: {
        type: 'object',
        properties: { goal: { type: 'string' }, specNeeded: { type: 'boolean' } },
        required: ['goal', 'specNeeded'],
      },
    });
    assert.equal(result.text.includes('specNeeded'), true);
    assert.equal(result.output.specNeeded, false);
    assert.equal(result.sessionId, 'ses_real');
    assert.equal(result.usage.inputTokens, 12856);
    assert.equal(result.usage.outputTokens, 25);
    assert.equal(result.usage.cachedInputTokens, 3072);
    assert.equal(result.usage.costUsd, 0);
  });
});
