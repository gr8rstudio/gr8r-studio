import fs from 'node:fs';
import path from 'node:path';

import { nextStage } from '../config/model.js';
import { parseStructured } from '../runners/structured.js';
import { openGate } from './gates.js';

const FIELD_RULES = {
  goal: { type: 'string', enum: ['answer', 'change', 'unclear'] },
  specNeeded: { type: 'boolean' },
  approved: { type: 'boolean' },
  complexity: { type: 'string', enum: ['XS', 'S', 'M', 'L', 'XL'] },
};

/** Build the output schema from the stage's declared fields and known field contracts. */
function stageSchema(stageDef) {
  const names = Array.isArray(stageDef.outputs) ? stageDef.outputs : [];
  if (!names.length) return null;
  return {
    type: 'object',
    properties: Object.fromEntries(names.map(name => [name, FIELD_RULES[name] || {}])),
    required: names,
  };
}

/** Execute one blueprint stage and decide what happens next. */
export function createEngine({ config, store, log, runner, runnerName = 'opencode' }) {
  function emit(runId, stageId, type, data) {
    const event = log.append({ runId, stageId, type, data });
    store.applyEvent(event);
    return event;
  }

  function buildPrompt(stageId, run) {
    const stageDef = config.stages[stageId];
    if (!stageDef) throw new Error(`unknown stage: ${stageId}`);
    const file = path.join(config.root, stageDef.prompt || `stages/${stageId}.md`);
    const body = fs.readFileSync(file, 'utf8');
    const context = {
      request: run.request ?? null,
      outputs: run.outputs ?? {},
      gateAnswer: run.gateAnswer ?? null,
    };
    return `${body.trim()}\n\n## Run context\n\n\`\`\`json\n${JSON.stringify(context, null, 2)}\n\`\`\`\n`;
  }

  async function executeStage(runId, stageId, { signal } = {}) {
    const run = store.getRun(runId);
    if (!run) throw new Error(`unknown run: ${runId}`);
    const stageDef = config.stages[stageId];
    if (!stageDef) throw new Error(`unknown stage: ${stageId}`);

    emit(runId, stageId, 'stage.started', { worker: stageDef.worker, runner: runnerName });
    try {
      const schema = stageSchema(stageDef);
      const result = await runner.run({
        runId,
        prompt: buildPrompt(stageId, run),
        cwd: run.worktree?.path || config.root,
        mode: stageId === 'spec' || stageId === 'implement' ? 'write' : 'read',
        agent: stageDef.worker,
        model: config.model,
        schema,
        signal,
      });
      const output = schema ? parseStructured(result.output ? JSON.stringify(result.output) : result.text, schema) : (result.output ?? null);
      const next = nextStage(config, stageId, output || {});
      emit(runId, stageId, 'stage.finished', { output, next });

      if (stageId === 'spec') {
        const gate = openGate({ runId, kind: 'spec_approval', questions: output?.questions || [] });
        emit(runId, stageId, 'gate.opened', { gate, next });
        return { status: 'awaiting_gate', next, gate, output };
      }
      if (next === 'end') {
        emit(runId, stageId, 'run.done', { report: output?.report ?? output, stageId });
        return { status: 'done', next, output };
      }
      return { status: 'running', next, output };
    } catch (error) {
      if (signal?.aborted) {
        emit(runId, stageId, 'run.cancelled', { reason: 'agent process aborted' });
      } else {
        emit(runId, stageId, 'run.failed', { error: error.message });
      }
      throw error;
    }
  }

  return { buildPrompt, executeStage };
}
