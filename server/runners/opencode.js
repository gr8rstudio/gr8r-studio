import { normalizeEvents, normalizeResult, normalizeUsage } from './normalize.js';
import { runProcess as spawnProcess } from './process.js';
import { parseStructured } from './structured.js';

/** Build `opencode run` arguments. The prompt is always one argv element, never a shell string. */
function buildArgs(request) {
  const { prompt, mode, model, session } = request ?? {};
  if (typeof prompt !== 'string' || prompt.length === 0) {
    throw new TypeError('prompt must be a non-empty string');
  }

  // --standalone keeps a private server scoped to this worktree instead of the
  // shared user-wide service, which can resolve the wrong project root.
  const argv = ['opencode', 'run', '--format', 'json', '--standalone'];
  if (model) argv.push('--model', String(model));
  // Worker personas live in stage prompts; OpenCode has no registered agent named "builder".
  if (session) argv.push('--session', String(session));
  // Only an explicit write stage may auto-approve tool use; read mode stays permission-safe.
  if (mode === 'write') argv.push('--auto');
  argv.push(prompt);
  return argv;
}

function parseOpencodeOutput(stdout) {
  const trimmed = String(stdout ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    // `opencode run --format json` emits JSONL events, not one JSON document.
  }
  const events = trimmed.split('\n').flatMap(line => {
    try {
      const value = JSON.parse(line);
      return value && typeof value === 'object' ? [value] : [];
    } catch {
      return [];
    }
  });
  if (!events.length) throw new Error('opencode produced invalid JSON output');
  const parts = events.flatMap(event => (Array.isArray(event.parts) ? event.parts : event.part ? [event.part] : []));
  const finish = events.find(event => event.part?.type === 'step-finish')?.part || {};
  return {
    parts,
    sessionID: events.find(event => event.sessionID)?.sessionID,
    tokens: finish.tokens,
    cost: finish.cost,
  };
}

function collectText(parsed) {
  if (!parsed) return '';
  const parts = Array.isArray(parsed.parts) ? parsed.parts : [];
  const text = parts
    .filter(part => part && part.type === 'text' && typeof part.text === 'string')
    .map(part => part.text)
    .join('\n');
  return text || (typeof parsed.text === 'string' ? parsed.text : '');
}

export function createOpencodeRunner({ runProcess = spawnProcess } = {}) {
  return {
    name: 'opencode',
    async run(request) {
      const argv = buildArgs(request);
      const proc = await runProcess(argv, {
        cwd: request.cwd,
        timeoutMs: request.timeoutMs,
        maxOutputBytes: request.maxOutputBytes,
        signal: request.signal,
      });

      const parsed = parseOpencodeOutput(proc.stdout);
      const text = collectText(parsed);
      const output = request.schema ? parseStructured(text, request.schema) : null;
      const events = normalizeEvents(parsed && Array.isArray(parsed.parts) ? parsed.parts : [], 'opencode');

      const result = normalizeResult({
        text,
        output,
        events,
        // PROVISIONAL: the OpenCode --format json usage shape is a representative sample, not a
        // verified contract. Re-check the token fields against a real `opencode run --format json`
        // output before relying on them; see normalize.js and ADR-0003.
        usage: normalizeUsage(parsed, 'opencode'),
        sessionId: parsed?.sessionID ?? parsed?.session_id,
        exitCode: proc.exitCode,
        durationMs: proc.durationMs,
      });

      if (typeof request.onEvent === 'function') {
        for (const event of result.events) request.onEvent(event);
      }
      return result;
    },
  };
}
