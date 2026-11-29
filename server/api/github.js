import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runProcess } from '../runners/process.js';

const JSON_FIELDS = 'number,title,url';
const PR_URL_MESSAGE = 'invalid pull request url: expected a GitHub PR URL';

function normalizedNumber(value, label) {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^[1-9]\d*$/.test(text)) throw new TypeError(`${label} must be a positive integer`);
  return text;
}

/**
 * Read-only adapter around the `gh` CLI. Every command is an argv array passed to the runner, so
 * issue text is never interpreted as shell input. Merging, closing, pushing and PR creation are
 * deliberately absent from this surface.
 */
export function createGithub({ execute = runProcess, repo } = {}) {
  if (typeof execute !== 'function') throw new TypeError('execute must be a function');

  async function call(argv) {
    const display = argv.join(' ');
    let result;
    try {
      result = await execute(argv, repo ? { cwd: repo } : {});
    } catch (error) {
      throw new Error(`gh failed (${display}): ${error?.message || String(error)}`, { cause: error });
    }
    if (result?.exitCode !== 0) {
      const detail = String(result?.stderr ?? '').trim() || `exit code ${result?.exitCode}`;
      throw new Error(`gh failed (${display}): ${detail}`);
    }
    return result;
  }

  async function listIssues({ label = 'factory', state = 'open' } = {}) {
    const argv = ['gh', 'issue', 'list', '--label', label, '--state', state, '--json', JSON_FIELDS];
    const result = await call(argv);
    let parsed;
    try {
      parsed = JSON.parse(String(result.stdout ?? '').trim() || '[]');
    } catch (error) {
      throw new Error(`gh returned invalid JSON (${argv.join(' ')}): ${error.message}`, { cause: error });
    }
    if (!Array.isArray(parsed)) {
      throw new Error(`gh returned a non-array payload (${argv.join(' ')})`);
    }
    return parsed;
  }

  async function commentIssue(number, body) {
    const issue = normalizedNumber(number, 'issue number');
    if (typeof body !== 'string') throw new TypeError('body must be a string');
    const directory = mkdtempSync(join(tmpdir(), 'factory-gh-'));
    const bodyFile = join(directory, 'body.md');
    try {
      writeFileSync(bodyFile, body, 'utf8');
      return await call(['gh', 'issue', 'comment', issue, '--body-file', bodyFile]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  function adoptPr(url) {
    if (typeof url !== 'string' || !url.trim()) throw new TypeError(PR_URL_MESSAGE);
    let parsed;
    try {
      parsed = new URL(url.trim());
    } catch {
      throw new TypeError(PR_URL_MESSAGE);
    }
    if (parsed.hostname.toLowerCase() !== 'github.com') {
      throw new TypeError(`${PR_URL_MESSAGE}: host must be github.com`);
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    const candidate = segments.length === 4 && segments[2] === 'pull' ? segments[3] : null;
    if (!candidate || !/^[1-9]\d*$/.test(candidate)) {
      throw new TypeError(`${PR_URL_MESSAGE}: expected /owner/repo/pull/<number>`);
    }
    return { url: url.trim(), number: Number(candidate) };
  }

  return { listIssues, commentIssue, adoptPr };
}
