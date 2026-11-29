import { spawn } from 'node:child_process';

const TRUNCATION_MARKER = '\n[output truncated by factory runner]\n';

function killGroup(child, signal) {
  try {
    if (process.platform === 'win32') child.kill(signal);
    else process.kill(-child.pid, signal);
  } catch {
    /* the process group is already gone */
  }
}

function collect(stream, state, key, onEvent) {
  let buffered = '';
  stream.on('data', chunk => {
    const text = chunk.toString('utf8');
    state.bytes[key] += Buffer.byteLength(text);
    if (state.bytes[key] <= state.limit) {
      state.parts[key].push(text);
    } else if (!state.truncated[key]) {
      state.truncated[key] = true;
      state.parts[key].push(TRUNCATION_MARKER);
    }
    if (onEvent) {
      buffered += text;
      const lines = buffered.split('\n');
      buffered = lines.pop();
      for (const line of lines) onEvent(line, key);
    }
  });
  stream.on('end', () => {
    if (onEvent && buffered) onEvent(buffered, key);
  });
}

/**
 * Spawn a CLI with an argv array (never a shell), in its own process group.
 * Timeouts and aborts kill the whole group so child agents cannot survive a cancelled stage.
 */
export function runProcess(argv, { cwd, env = {}, timeoutMs = 900000, maxOutputBytes = 10 * 1024 * 1024, killGraceMs = 250, signal, onEvent } = {}) {
  if (!Array.isArray(argv) || argv.length === 0) {
    throw new TypeError('argv must be a non-empty array');
  }
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const state = {
      parts: { stdout: [], stderr: [] },
      bytes: { stdout: 0, stderr: 0 },
      truncated: { stdout: false, stderr: false },
      limit: maxOutputBytes,
    };
    let settled = false;
    let timeoutTimer;
    let killTimer;

    const child = spawn(argv[0], argv.slice(1), {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });

    const cleanup = () => {
      clearTimeout(timeoutTimer);
      clearTimeout(killTimer);
      if (signal) signal.removeEventListener('abort', abort);
    };
    const abort = () => fail(new Error('agent process aborted'));
    const fail = error => {
      if (settled) return;
      settled = true;
      killGroup(child, 'SIGTERM');
      killTimer = setTimeout(() => killGroup(child, 'SIGKILL'), killGraceMs);
      killTimer.unref?.();
      cleanup();
      reject(error);
    };

    if (signal) {
      if (signal.aborted) {
        fail(new Error('agent process aborted'));
        return;
      }
      signal.addEventListener('abort', abort, { once: true });
    }
    timeoutTimer = setTimeout(() => fail(new Error(`agent process timed out after ${timeoutMs}ms`)), timeoutMs);

    collect(child.stdout, state, 'stdout', onEvent);
    collect(child.stderr, state, 'stderr', onEvent);
    child.on('error', fail);
    child.on('close', code => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        stdout: state.parts.stdout.join(''),
        stderr: state.parts.stderr.join(''),
        exitCode: code,
        durationMs: Date.now() - started,
        truncated: { ...state.truncated },
      });
    });
  });
}
