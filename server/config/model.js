import { END_STAGE, parseRule } from './schema.js';

/** Convert one config transition (string or object) into a parsed rule. */
function transition(def) {
  if (typeof def === 'string') return { stage: def, rule: { kind: 'otherwise' } };
  return { stage: def.stage, rule: parseRule(def.when) };
}

/**
 * Build the class-free factory model from raw config.
 * Assumes validation has already run; rules are parsed here for deterministic routing.
 */
export function toModel(raw) {
  const stages = {};
  for (const [id, def] of Object.entries(raw.doc?.blueprint?.stages || {})) {
    const to = def.to ?? [];
    stages[id] = {
      id,
      worker: def.worker,
      prompt: def.prompt,
      inputs: def.inputs ?? [],
      outputs: def.outputs ?? [],
      transitions: (Array.isArray(to) ? to : [to]).map(transition),
    };
  }
  return {
    schemaVersion: raw.doc?.schemaVersion,
    name: raw.doc?.name,
    root: raw.root,
    targetRepo: raw.targetRepo,
    defaultBranch: raw.doc?.defaultBranch,
    agentDefaults: raw.doc?.agentDefaults || {},
    start: raw.doc?.blueprint?.start,
    stages,
  };
}

function fieldValue(outputs, field) {
  return field.split('.').reduce((value, key) => (value == null ? undefined : value[key]), outputs);
}

/** Resolve the first matching transition; `otherwise` is terminal, `end` is a no-op. */
export function nextStage(model, stageId, outputs = {}) {
  if (stageId === END_STAGE) return END_STAGE;
  const stage = model.stages[stageId];
  if (!stage) throw new Error(`unknown stage: ${stageId}`);
  for (const { stage: target, rule } of stage.transitions) {
    if (rule.kind === 'otherwise') return target;
    const matched = rule.conditions.every(({ field, op, value }) => {
      const actual = fieldValue(outputs, field);
      return op === '==' ? actual === value : actual !== value;
    });
    if (matched) return target;
  }
  throw new Error(`no transition matched for stage "${stageId}"`);
}
