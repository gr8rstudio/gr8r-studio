import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadFactoryConfig } from '../../server/config/validate.js';
import { nextStage } from '../../server/config/model.js';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const factoryDir = path.join(repo, 'factory');

describe('canonical factory definition', () => {
  it('loads and validates with all five stages', () => {
    const model = loadFactoryConfig(factoryDir);
    assert.equal(model.name, 'Gr8r Factory');
    assert.equal(model.start, 'triage');
    assert.deepEqual(Object.keys(model.stages).sort(), ['handoff', 'implement', 'review', 'spec', 'triage']);
    assert.equal(path.resolve(model.targetRepo), path.resolve(factoryDir, '../scratch-repo'));
  });

  it('routes the triage branches deterministically', () => {
    const model = loadFactoryConfig(factoryDir);
    assert.equal(nextStage(model, 'triage', { specNeeded: true }), 'spec');
    assert.equal(nextStage(model, 'triage', { goal: 'change', specNeeded: false }), 'implement');
    assert.equal(nextStage(model, 'triage', { goal: 'answer', specNeeded: false }), 'handoff');
  });

  it('keeps the spec approval gate and ends at handoff', () => {
    const model = loadFactoryConfig(factoryDir);
    assert.equal(nextStage(model, 'spec', { approved: true }), 'implement');
    assert.equal(nextStage(model, 'spec', { approved: false }), 'spec');
    assert.equal(nextStage(model, 'implement', {}), 'review');
    assert.equal(nextStage(model, 'review', {}), 'handoff');
    assert.equal(nextStage(model, 'handoff', {}), 'end');
  });

  it('ships every referenced skill, automation and runner file', () => {
    for (const file of [
      'skills/static-checks/SKILL.md',
      'skills/ui-verification/SKILL.md',
      'skills/merge-risk/SKILL.md',
      'automations/manual.md',
      'automations/github-issues.md',
      'automations/error-monitor.md',
      'runners/default.yaml',
    ]) {
      assert.ok(fs.existsSync(path.join(factoryDir, file)), `missing ${file}`);
    }
  });
});
