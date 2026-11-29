import { createOpencodeRunner } from './opencode.js';

const RUNNER_NAMES = ['opencode', 'claude', 'codex'];

/**
 * Resolve an adapter factory by name. Claude and Codex are loaded with dynamic
 * import() so this registry works even when those adapters are not installed yet.
 */
async function loadFactory(name) {
  switch (name) {
    case 'opencode':
      return createOpencodeRunner;
    case 'claude':
      return (await import('./claude.js')).createClaudeRunner;
    case 'codex':
      return (await import('./codex.js')).createCodexRunner;
    default:
      return null;
  }
}

/** Names of the adapters this registry knows about, whether or not they are installed. */
export function listRunners() {
  return [...RUNNER_NAMES];
}

/** Create an adapter exposing the shared `run(request)` contract. */
export async function createRunner(name) {
  let factory;
  try {
    factory = await loadFactory(name);
  } catch (error) {
    // A missing adapter should be actionable, not a raw module-resolution stack.
    const missingAdapter = error?.code === 'ERR_MODULE_NOT_FOUND' && (!error.url || error.url.endsWith(`/${name}.js`));
    if (missingAdapter) throw new Error(`Unknown or unavailable runner: ${name}`);
    throw error;
  }
  if (typeof factory !== 'function') throw new Error(`Unknown or unavailable runner: ${name}`);
  return factory();
}
