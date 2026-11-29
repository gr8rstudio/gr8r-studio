import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { normalizeEvents, normalizeResult, normalizeUsage } from './normalize.js';
import { runProcess } from './process.js';
import { parseStructured } from './structured.js';

// NOTE: The local `codex` binary is broken in this environment (MODULE_NOT_FOUND from a WSL path),
// so live verification is blocked. This adapter is verified with fixtures only until it is repaired.

const COMMAND = 'codex';

function buildArgs(request, schemaPath, outputPath) {
  // Prompt stays a single argv element; no shell is involved. Read mode relies on Codex's default
  // read-only sandbox, so only write mode passes an explicit sandbox flag.
  const argv = [COMMAND, 'exec', request.prompt, '--json'];
  if (schemaPath) argv.push('--output-schema', schemaPath, '-o', outputPath);
  if (request.mode === 'write') argv.push('--sandbox', 'workspace-write');
  return argv;
}

function lastMessageText(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const item = events[index].data && events[index].data.item;
    if (item && item.type === 'agent_message' && typeof item.text === 'string') return item.text;
  }
  return '';
}

function sessionIdFrom(events) {
  for (const event of events) {
    if (typeof event.data.thread_id === 'string') return event.data.thread_id;
  }
  return null;
}

function readLastMessage(outputPath) {
  if (!fs.existsSync(outputPath)) throw new Error('codex did not write the last message file');
  return fs.readFileSync(outputPath, 'utf8');
}

/**
 * `execute` is injectable so tests can inspect argv without a working Codex binary.
 * The default is the shared process helper (argv array, detached group, bounded output).
 */
export function createCodexRunner({ execute = runProcess } = {}) {
  return {
    name: 'codex',
    async run(request = {}) {
      let tempDir;
      try {
        let schemaPath;
        let outputPath;
        if (request.schema) {
          tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-codex-'));
          schemaPath = path.join(tempDir, 'schema.json');
          outputPath = path.join(tempDir, 'last-message.json');
          fs.writeFileSync(schemaPath, JSON.stringify(request.schema));
        }

        const onEvent = request.onEvent
          ? (line, stream) => {
              if (stream !== 'stdout') return;
              const [event] = normalizeEvents([line], 'codex');
              if (event) request.onEvent(event);
            }
          : undefined;

        const proc = await execute(buildArgs(request, schemaPath, outputPath), {
          cwd: request.cwd,
          env: request.env,
          timeoutMs: request.timeoutMs,
          signal: request.signal,
          onEvent,
        });

        const lines = (typeof proc.stdout === 'string' ? proc.stdout : '').split('\n');
        const events = normalizeEvents(lines, 'codex');
        let text = lastMessageText(events);
        let output = null;
        if (outputPath) {
          text = readLastMessage(outputPath);
          output = parseStructured(text, request.schema);
        }

        return normalizeResult({
          text,
          output,
          events,
          usage: normalizeUsage(lines, 'codex'),
          sessionId: sessionIdFrom(events),
          exitCode: proc.exitCode,
          durationMs: proc.durationMs,
        });
      } finally {
        if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
      }
    },
  };
}
