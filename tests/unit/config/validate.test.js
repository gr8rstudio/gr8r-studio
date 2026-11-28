import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readConfigFiles } from '../../../server/config/load.js';
import { ConfigError, loadFactoryConfig, validate } from '../../../server/config/validate.js';

const fixture = fileURLToPath(new URL('../../fixtures/config/valid', import.meta.url));
const valid = () => structuredClone(readConfigFiles(fixture));

const cases = [
  ['missing blueprint.start', raw => delete raw.doc.blueprint.start, 'blueprint.start'],
  ['unknown top-level worker', raw => (raw.doc.blueprint.worker = 'nobody'), 'blueprint.worker'],
  ['unknown stage worker', raw => (raw.doc.blueprint.stages.handoff.worker = 'ghost'), 'blueprint.stages.handoff.worker'],
  ['unknown next stage', raw => (raw.doc.blueprint.stages.handoff.to = [{ stage: 'missing', when: 'otherwise' }]), 'blueprint.stages.handoff.to[0].stage'],
  ['transition without stage', raw => (raw.doc.blueprint.stages.handoff.to = [{ when: 'otherwise' }]), 'blueprint.stages.handoff.to[0].stage'],
  ['malformed rule', raw => (raw.doc.blueprint.stages.handoff.to = [{ stage: 'end', when: 'goal => change' }]), 'blueprint.stages.handoff.to[0].when'],
  ['missing prompt file', raw => (raw.doc.blueprint.stages.handoff.prompt = 'stages/nope.md'), 'blueprint.stages.handoff.prompt'],
  ['absolute targetRepo', raw => (raw.doc.targetRepo = '/tmp/scratch'), 'targetRepo'],
  [
    'transition cycle',
    raw => {
      raw.doc.blueprint.start = 'a';
      raw.doc.blueprint.stages = {
        a: { worker: 'foreman', to: 'b' },
        b: { worker: 'foreman', to: 'a' },
      };
    },
    'blueprint.stages.a.to',
  ],
];

describe('validate', () => {
  it('accepts the valid fixture with zero issues', () => {
    assert.deepEqual(validate(valid()), []);
  });

  for (const [name, mutate, field] of cases) {
    it(`rejects ${name} with a field-level issue`, () => {
      const raw = valid();
      mutate(raw);
      const issues = validate(raw);
      assert.ok(
        issues.some(issue => issue.field === field && issue.file === 'factory.yaml' && issue.reason),
        `expected an issue for ${field}, got ${JSON.stringify(issues)}`,
      );
    });
  }
});

describe('loadFactoryConfig', () => {
  it('returns a usable model for valid config', () => {
    const model = loadFactoryConfig(fixture);
    assert.equal(model.name, 'Fixture Factory');
    assert.equal(model.start, 'handoff');
    assert.ok(model.stages.handoff);
  });

  it('throws ConfigError instead of returning a partial model', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-invalid-'));
    fs.cpSync(fixture, root, { recursive: true });
    const text = fs.readFileSync(path.join(root, 'factory.yaml'), 'utf8');
    fs.writeFileSync(path.join(root, 'factory.yaml'), text.replace('start: handoff', 'start: ghost'));
    try {
      assert.throws(() => loadFactoryConfig(root), ConfigError);
      assert.throws(() => loadFactoryConfig(root), /blueprint\.start/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('lets the YAML parser reject duplicate stage ids', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-duplicate-'));
    const text = fs.readFileSync(path.join(fixture, 'factory.yaml'), 'utf8');
    fs.writeFileSync(path.join(root, 'factory.yaml'), text + '    handoff:\n      worker: foreman\n      to: end\n');
    try {
      assert.throws(() => readConfigFiles(root), /unique/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
