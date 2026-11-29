#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

import { runProcess as spawnProcess } from './process.js';

const ADAPTERS = [
  { name: 'opencode', command: 'opencode' },
  { name: 'claude', command: 'claude' },
  { name: 'codex', command: 'codex' },
];

function extractVersion(text) {
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const match = line.match(/v?\d+(?:\.\d+)*(?:[-+][\w.-]+)?/);
    if (match) return match[0];
  }
  return null;
}

/**
 * Ask each CLI for `--version` only. This never starts an agent session and
 * never reads credentials; unavailable adapters are reported, not thrown.
 */
export async function checkRunners({ adapters = ADAPTERS, run = spawnProcess } = {}) {
  const checks = [];
  for (const { name, command } of adapters) {
    try {
      const proc = await run([command, '--version'], { timeoutMs: 10000, maxOutputBytes: 64 * 1024 });
      const available = proc.exitCode === 0;
      checks.push({
        name,
        available,
        version: available ? (extractVersion(proc.stdout) ?? extractVersion(proc.stderr) ?? 'unknown') : null,
      });
    } catch {
      checks.push({ name, available: false, version: null });
    }
  }
  return checks;
}

/** Render the doctor report as one line per adapter. */
export function formatReport(checks) {
  return checks.map(({ name, available, version }) => (available ? `${name}: available (${version})` : `${name}: not installed`)).join('\n');
}

/** Exit non-zero only when no adapter is installed at all. */
export async function main() {
  const checks = await checkRunners();
  console.log(formatReport(checks));
  return checks.some(check => check.available) ? 0 : 1;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  process.exitCode = await main();
}
