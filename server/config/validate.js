import path from 'node:path';

import { readConfigFiles } from './load.js';
import { toModel } from './model.js';
import { parseRule } from './schema.js';

export class ConfigError extends Error {
  constructor(issues) {
    super(issues.map(issue => `${issue.file}:${issue.field}: ${issue.reason}`).join('\n'));
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

function workerIds(files) {
  return new Set(
    Object.keys(files)
      .map(file => /^workers\/([^/]+)\/worker\.md$/.exec(file))
      .filter(Boolean)
      .map(match => match[1]),
  );
}

/** Pure validation: returns issues with file and field; never mutates the input. */
export function validate(raw) {
  const issues = [];
  const add = (field, reason, file = 'factory.yaml') => issues.push({ file, field, reason });
  const doc = raw.doc || {};
  const blueprint = doc.blueprint || {};
  const stages = blueprint.stages || {};
  const files = raw.files || {};
  const workers = workerIds(files);

  if (doc.schemaVersion !== 'v1') add('schemaVersion', 'must be v1');
  if (typeof doc.name !== 'string' || !doc.name) add('name', 'must be a non-empty string');
  if (typeof doc.targetRepo === 'string' && path.isAbsolute(doc.targetRepo)) {
    add('targetRepo', 'must be relative to the config root');
  }
  if (typeof blueprint.start !== 'string' || !blueprint.start) {
    add('blueprint.start', 'must name a stage');
  }
  if (!stages || typeof stages !== 'object' || Array.isArray(stages)) {
    add('blueprint.stages', 'must be a mapping of stage ids');
    return issues;
  }
  if (blueprint.start && blueprint.start !== 'end' && !stages[blueprint.start]) {
    add('blueprint.start', `unknown stage "${blueprint.start}"`);
  }
  if (typeof blueprint.worker === 'string' && !workers.has(blueprint.worker)) {
    add('blueprint.worker', `unknown worker "${blueprint.worker}"`);
  }

  const adjacency = {};
  for (const [id, stage] of Object.entries(stages)) {
    if (typeof stage?.worker !== 'string' || !workers.has(stage.worker)) {
      add(`blueprint.stages.${id}.worker`, `unknown worker "${stage?.worker}"`);
    }
    if (typeof stage?.prompt === 'string' && !files[stage.prompt]) {
      add(`blueprint.stages.${id}.prompt`, `missing file "${stage.prompt}"`);
    }
    const to = stage?.to ?? [];
    const rawTransitions = Array.isArray(to) ? to : [to];
    const transitions = rawTransitions.map(t => (typeof t === 'string' ? { stage: t, when: 'otherwise' } : t));
    if (!transitions.length) add(`blueprint.stages.${id}.to`, 'stage has no transitions');
    adjacency[id] = [];
    transitions.forEach((transition, index) => {
      const field = `blueprint.stages.${id}.to[${index}]`;
      if (!transition || typeof transition !== 'object' || !transition.stage) {
        add(`${field}.stage`, 'transition must name a stage');
        return;
      }
      if (transition.stage !== 'end' && !stages[transition.stage]) {
        add(`${field}.stage`, `unknown stage "${transition.stage}"`);
      }
      adjacency[id].push(transition.stage);
      if (typeof transition.when === 'string') {
        try {
          parseRule(transition.when);
        } catch (error) {
          add(`${field}.when`, error.message);
        }
      } else if (transition.when !== undefined) {
        add(`${field}.when`, 'must be a rule string');
      }
    });
  }

  const color = new Map();
  const stack = [];
  function visit(id) {
    color.set(id, 'gray');
    stack.push(id);
    for (const target of adjacency[id] || []) {
      if (!stages[target] || target === 'end' || target === id) continue; // self-loop is a human gate
      if (color.get(target) === 'gray') {
        for (const node of stack.slice(stack.indexOf(target))) {
          add(`blueprint.stages.${node}.to`, 'transition cycle');
        }
      } else if (!color.has(target)) {
        visit(target);
      }
    }
    stack.pop();
    color.set(id, 'black');
  }
  if (stages[blueprint.start]) visit(blueprint.start);

  return issues;
}

/** Read, validate and build the model. Invalid config never yields a partial model. */
export function loadFactoryConfig(root) {
  const raw = readConfigFiles(root);
  const issues = validate(raw);
  if (issues.length) throw new ConfigError(issues);
  return toModel(raw);
}
