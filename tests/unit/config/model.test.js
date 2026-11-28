import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseRule } from '../../../server/config/schema.js';
import { nextStage, toModel } from '../../../server/config/model.js';

function triageRaw() {
  return {
    root: '/factory',
    targetRepo: '/scratch',
    doc: {
      name: 'Fixture Factory',
      blueprint: {
        worker: 'foreman',
        start: 'triage',
        stages: {
          triage: {
            worker: 'builder',
            prompt: 'stages/triage.md',
            to: [
              { stage: 'spec', when: 'specNeeded == true' },
              { stage: 'implement', when: 'goal == change && specNeeded == false' },
              { stage: 'handoff', when: 'otherwise' },
            ],
          },
          spec: { worker: 'builder', to: { stage: 'implement', when: 'approved == true' } },
          implement: { worker: 'builder', to: 'end' },
          handoff: { worker: 'foreman', to: 'end' },
        },
      },
    },
  };
}

describe('parseRule', () => {
  it('parses equality into a typed condition', () => {
    assert.deepEqual(parseRule('specNeeded == true'), {
      kind: 'match',
      conditions: [{ field: 'specNeeded', op: '==', value: true }],
    });
  });

  it('parses inequality and multiple conditions', () => {
    assert.deepEqual(parseRule('goal != answer && specNeeded == false'), {
      kind: 'match',
      conditions: [
        { field: 'goal', op: '!=', value: 'answer' },
        { field: 'specNeeded', op: '==', value: false },
      ],
    });
  });

  it('parses the otherwise sentinel', () => {
    assert.deepEqual(parseRule('  Otherwise  '), { kind: 'otherwise' });
  });

  it('rejects invalid syntax with the condition number', () => {
    assert.throws(() => parseRule('goal == change && bad => value'), /condition 2/);
  });

  it('rejects code-like expressions instead of evaluating them', () => {
    assert.throws(() => parseRule('goal == process.exit()'), /condition 1/);
  });
});

describe('toModel and nextStage', () => {
  it('converts config transitions into parsed rules', () => {
    const model = toModel(triageRaw());
    assert.equal(model.start, 'triage');
    assert.equal(model.stages.triage.transitions.length, 3);
    assert.equal(model.stages.triage.transitions[0].rule.kind, 'match');
    assert.equal(model.stages.implement.transitions[0].rule.kind, 'otherwise');
  });

  it('routes each of the three triage branches', () => {
    const model = toModel(triageRaw());
    assert.equal(nextStage(model, 'triage', { specNeeded: true }), 'spec');
    assert.equal(nextStage(model, 'triage', { goal: 'change', specNeeded: false }), 'implement');
    assert.equal(nextStage(model, 'triage', { goal: 'answer', specNeeded: false }), 'handoff');
  });

  it('treats end as terminal', () => {
    assert.equal(nextStage(toModel(triageRaw()), 'end', {}), 'end');
  });

  it('throws when no rule matches and there is no otherwise', () => {
    const raw = triageRaw();
    raw.doc.blueprint.stages.triage.to = [{ stage: 'spec', when: 'specNeeded == true' }];
    assert.throws(() => nextStage(toModel(raw), 'triage', { specNeeded: false }), /no transition matched/);
  });

  it('throws for an unknown stage', () => {
    assert.throws(() => nextStage(toModel(triageRaw()), 'missing', {}), /unknown stage/);
  });
});
