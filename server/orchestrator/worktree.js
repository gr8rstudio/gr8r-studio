import fs from 'node:fs';
import path from 'node:path';

import { runProcess } from '../runners/process.js';

const BRANCH_PREFIX = 'factory';
const WORKTREE_ROOT = ['.factory', 'worktrees'];
const MAX_GIT_OUTPUT_BYTES = 1024 * 1024;

// One promise chain per repository keeps add/remove/list from racing on git's lock files.
const queues = new Map();

/**
 * Serialise a worktree operation for one repository. A failing operation must not
 * block the next one, so the chain always invokes `fn` regardless of the prior result.
 */
export function withWorktreeLock(repo, fn) {
  const key = path.resolve(repo);
  const prior = queues.get(key) ?? Promise.resolve();
  const next = prior.then(fn, fn);
  const settled = next.then(
    () => {},
    () => {},
  );
  queues.set(key, settled);
  void settled.then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  return next;
}

function sanitiseSegment(value, label) {
  const cleaned = String(value)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/\.\./g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  if (!cleaned) throw new TypeError(`${label} must contain at least one safe character`);
  return cleaned;
}

function assertSafeRunId(runId) {
  if (typeof runId !== 'string' || !runId || /[/\\]/.test(runId) || runId === '.' || runId === '..' || runId.includes('..')) {
    throw new TypeError('runId must be a single safe path segment');
  }
}

async function runGit(argv, cwd) {
  const result = await runProcess(argv, { cwd, maxOutputBytes: MAX_GIT_OUTPUT_BYTES });
  if (result.exitCode !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    const suffix = detail ? `: ${detail}` : '';
    throw new Error(`${argv.join(' ')} failed with exit code ${result.exitCode}${suffix}`);
  }
  return result.stdout;
}

function parsePorcelain(output) {
  const records = [];
  let current = null;
  const flush = () => {
    if (current && current.path) records.push(current);
    current = null;
  };

  for (const line of output.split('\n')) {
    if (!line) {
      flush();
      continue;
    }
    const separator = line.indexOf(' ');
    const key = separator === -1 ? line : line.slice(0, separator);
    const value = separator === -1 ? '' : line.slice(separator + 1);
    if (key === 'worktree') {
      flush();
      current = { path: value, head: null, branch: null, bare: false, detached: false, locked: null, prunable: null };
    } else if (!current) {
      continue;
    } else if (key === 'HEAD') {
      current.head = value;
    } else if (key === 'branch') {
      current.branch = value.startsWith('refs/heads/') ? value.slice('refs/heads/'.length) : value;
    } else if (key === 'bare') {
      current.bare = true;
    } else if (key === 'detached') {
      current.detached = true;
    } else if (key === 'locked') {
      current.locked = value || true;
    } else if (key === 'prunable') {
      current.prunable = value || true;
    }
  }
  flush();
  return records;
}

/**
 * Create an isolated worktree for a run on `factory/<runId>/<slug>`.
 * The slug is reduced to git-safe characters; run ids are expected to be UUIDs.
 */
export async function addWorktree({ repo, runId, slug = 'task', base = 'HEAD' }) {
  assertSafeRunId(runId);
  const branch = `${BRANCH_PREFIX}/${runId}/${sanitiseSegment(slug, 'slug')}`;
  const repoRoot = path.resolve(repo);
  const worktreePath = path.join(repoRoot, ...WORKTREE_ROOT, runId);

  return withWorktreeLock(repoRoot, async () => {
    fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
    await runGit(['git', 'worktree', 'add', '-b', branch, worktreePath, base], repoRoot);
    return { path: worktreePath, branch };
  });
}

/** Remove a worktree. A dirty worktree requires `force: true`. */
export async function removeWorktree({ repo, path: worktreePath, force = false }) {
  const repoRoot = path.resolve(repo);
  const target = path.resolve(worktreePath);
  return withWorktreeLock(repoRoot, () => {
    const argv = ['git', 'worktree', 'remove', ...(force ? ['--force'] : []), target];
    return runGit(argv, repoRoot);
  });
}

/** Parse `git worktree list --porcelain` into stable records. */
export async function listWorktrees(repo) {
  const repoRoot = path.resolve(repo);
  const output = await withWorktreeLock(repoRoot, () => runGit(['git', 'worktree', 'list', '--porcelain'], repoRoot));
  return parsePorcelain(output);
}
