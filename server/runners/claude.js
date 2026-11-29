import { runProcess } from './process.js';
import { parseStructured, StructuredOutputError } from './structured.js';
import { normalizeUsage, normalizeEvents, normalizeResult } from './normalize.js';

// Read-only tool set for `mode: 'read'`. Write mode uses Claude Code's default tools:
// we deliberately never pass a permission-bypass flag of any kind.
const READ_ONLY_TOOLS = 'Read,Glob,Grep';

/**
 * Build the argv array for a Claude Code print-mode invocation.
 * The prompt is always a single argv element; no shell string is ever constructed.
 */
function buildArgs(request, executable) {
  const { prompt, mode, model, agent, schema } = request;
  const argv = [executable, '-p', prompt, '--output-format', 'json'];
  if (schema) argv.push('--json-schema', JSON.stringify(schema));
  if (model) argv.push('--model', model);
  if (agent) argv.push('--agent', agent);
  if (mode === 'read') argv.push('--tools', READ_ONLY_TOOLS);
  return argv;
}

/** With a schema, use a structured field on the JSON object or the final result text. */
function extractOutput(parsed, schema) {
  const candidate = parsed.structured ?? parsed.structured_output ?? parsed.output ?? parsed.result;
  const text = typeof candidate === 'string' ? candidate : JSON.stringify(candidate);
  return parseStructured(text, schema);
}

function normalise(proc, request) {
  let parsed;
  try {
    parsed = JSON.parse(proc.stdout);
  } catch {
    throw new StructuredOutputError('Claude print-mode stdout was not valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new StructuredOutputError('Claude print-mode stdout was not a JSON object');
  }

  const output = request.schema ? extractOutput(parsed, request.schema) : null;
  return normalizeResult({
    text: typeof parsed.result === 'string' ? parsed.result : '',
    output,
    events: normalizeEvents([JSON.stringify(parsed)], 'claude'),
    usage: normalizeUsage(parsed, 'claude'),
    sessionId: parsed.session_id,
    exitCode: proc.exitCode,
    durationMs: proc.durationMs,
  });
}

/**
 * Claude Code adapter: `claude -p <prompt> --output-format json`.
 * `processRunner` is injectable for hermetic tests; production uses the shared process helper.
 */
export function createClaudeRunner({ executable = 'claude', processRunner = runProcess } = {}) {
  return {
    name: 'claude',
    async run(request) {
      const argv = buildArgs(request, executable);
      const proc = await processRunner(argv, {
        cwd: request.cwd,
        env: request.env,
        timeoutMs: request.timeoutMs,
        maxOutputBytes: request.maxOutputBytes,
        signal: request.signal,
        onEvent: request.onEvent,
      });
      return normalise(proc, request);
    },
  };
}
