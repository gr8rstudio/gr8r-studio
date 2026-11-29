import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseStructured, StructuredOutputError } from '../../../server/runners/structured.js';

describe('parseStructured', () => {
  it('returns the object from a bare JSON document', () => {
    const schema = {
      type: 'object',
      properties: { title: { type: 'string' }, count: { type: 'integer' } },
      required: ['title'],
    };
    assert.deepEqual(parseStructured('{"title":"Fix the bug","count":2}', schema), { title: 'Fix the bug', count: 2 });
  });

  it('returns the object from a fenced JSON block surrounded by prose', () => {
    const text = 'Here is the result:\n```json\n{"title":"Fix the bug","count":2}\n```\nDone.';
    const schema = {
      type: 'object',
      properties: { title: { type: 'string' }, count: { type: 'integer' } },
      required: ['title'],
    };
    assert.deepEqual(parseStructured(text, schema), { title: 'Fix the bug', count: 2 });
  });

  it('returns the object from a fenced YAML block with primitive values', () => {
    const text = ['```yaml', 'title: Fix the bug', 'count: 2', 'ratio: 0.75', 'approved: true', 'verdict: pass', '```'].join('\n');
    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        count: { type: 'integer' },
        ratio: { type: 'number' },
        approved: { type: 'boolean' },
        verdict: { enum: ['pass', 'fail'] },
      },
      required: ['title'],
    };
    assert.deepEqual(parseStructured(text, schema), { title: 'Fix the bug', count: 2, ratio: 0.75, approved: true, verdict: 'pass' });
  });

  it('throws StructuredOutputError naming a missing required field', () => {
    const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
    assert.throws(() => parseStructured('{}', schema), { name: 'StructuredOutputError', message: /title/ });
  });

  it('throws StructuredOutputError naming a property with the wrong type', () => {
    const schema = { type: 'object', properties: { count: { type: 'integer' } }, required: ['count'] };
    assert.throws(() => parseStructured('{"count":"two"}', schema), { name: 'StructuredOutputError', message: /count.*integer/ });
  });

  it('throws StructuredOutputError naming a property with an unknown enum value', () => {
    const schema = { type: 'object', properties: { verdict: { enum: ['pass', 'fail'] } }, required: ['verdict'] };
    assert.throws(() => parseStructured('{"verdict":"maybe"}', schema), { name: 'StructuredOutputError', message: /verdict/ });
  });

  it('throws StructuredOutputError for malformed bare JSON', () => {
    const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
    assert.throws(() => parseStructured('{"title": broken,}', schema), StructuredOutputError);
  });

  it('throws StructuredOutputError for malformed fenced YAML', () => {
    const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
    assert.throws(() => parseStructured('```yaml\nfoo: [unclosed\n```', schema), StructuredOutputError);
  });

  it('throws StructuredOutputError when the top-level value is not an object', () => {
    const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
    assert.throws(() => parseStructured('[1, 2]', schema), { name: 'StructuredOutputError', message: /object/ });
  });

  it('never returns a partial object when a later property fails validation', () => {
    const schema = {
      type: 'object',
      properties: { title: { type: 'string' }, verdict: { enum: ['pass', 'fail'] } },
      required: ['title', 'verdict'],
    };
    let result;
    assert.throws(() => {
      result = parseStructured('{"title":"valid prefix","verdict":"unknown"}', schema);
    }, StructuredOutputError);
    assert.equal(result, undefined);
  });

  it('ignores unsupported JSON Schema keywords instead of enforcing them', () => {
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { title: { type: 'string', minLength: 100, pattern: '^z' } },
      required: ['title'],
      additionalProperties: false,
    };
    assert.deepEqual(parseStructured('{"extra":1,"title":"ok"}', schema), { extra: 1, title: 'ok' });
  });
});
