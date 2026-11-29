import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { addWorktree, listWorktrees, removeWorktree } from '../../../server/orchestrator/worktree.js';

function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
}

function makeRepo(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-worktree-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  git(repo, 'init', '-q');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Factory Test');
  fs.writeFileSync(path.join(repo, 'README.md'), 'hello\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-qm', 'initial commit');
  return repo;
}

describe('addWorktree', () => {
  it('creates a run-scoped branch with a sanitised slug and a worktree on it', async t => {
    const repo = makeRepo(t);

    const added = await addWorktree({ repo, runId: 'run-1', slug: 'fix bug/42!' });

    assert.equal(added.branch, 'factory/run-1/fix-bug-42');
    assert.equal(added.path, path.join(repo, '.factory', 'worktrees', 'run-1'));
    assert.ok(fs.existsSync(path.join(added.path, 'README.md')));
    assert.equal(git(added.path, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), added.branch);

    const records = await listWorktrees(repo);
    assert.ok(
      records.some(record => record.path === added.path && record.branch === added.branch),
      'the new worktree must appear in git worktree list --porcelain',
    );
  });

  it('defaults the slug to task and the base to HEAD', async t => {
    const repo = makeRepo(t);

    const added = await addWorktree({ repo, runId: 'run-default' });

    assert.equal(added.branch, 'factory/run-default/task');
    assert.ok(fs.existsSync(path.join(added.path, 'README.md')));
  });
});

describe('listWorktrees', () => {
  it('parses porcelain records into path, head and branch', async t => {
    const repo = makeRepo(t);
    const added = await addWorktree({ repo, runId: 'parse-run' });

    const records = await listWorktrees(repo);
    const record = records.find(item => item.path === added.path);

    assert.ok(record, 'worktree record must be present');
    assert.equal(record.branch, added.branch);
    assert.match(record.head, /^[0-9a-f]{40}$/);
    assert.equal(record.bare, false);
    assert.equal(record.detached, false);
  });
});

describe('removeWorktree', () => {
  it('removes the worktree and leaves no porcelain entry behind', async t => {
    const repo = makeRepo(t);
    const added = await addWorktree({ repo, runId: 'remove-run' });

    await removeWorktree({ repo, path: added.path });

    assert.ok(!fs.existsSync(added.path));
    assert.ok(!git(repo, 'worktree', 'list', '--porcelain').includes(added.path));
    assert.ok(!(await listWorktrees(repo)).some(record => record.path === added.path));
  });

  it('rejects a dirty worktree without force and removes it with force', async t => {
    const repo = makeRepo(t);
    const added = await addWorktree({ repo, runId: 'dirty-run' });
    fs.writeFileSync(path.join(added.path, 'README.md'), 'local edit\n');

    await assert.rejects(
      () => removeWorktree({ repo, path: added.path }),
      error => {
        assert.match(error.message, /git worktree remove/);
        assert.match(error.message, /modified|dirty|contains modified/i);
        return true;
      },
    );
    assert.ok(fs.existsSync(added.path));

    await removeWorktree({ repo, path: added.path, force: true });
    assert.ok(!fs.existsSync(added.path));
  });
});

describe('concurrent worktree operations', () => {
  it('adds two worktrees at once with distinct branches and paths', async t => {
    const repo = makeRepo(t);

    const [first, second] = await Promise.all([addWorktree({ repo, runId: 'run-a', slug: 'one' }), addWorktree({ repo, runId: 'run-b', slug: 'two' })]);

    assert.notEqual(first.branch, second.branch);
    assert.notEqual(first.path, second.path);
    assert.ok(fs.existsSync(path.join(first.path, 'README.md')));
    assert.ok(fs.existsSync(path.join(second.path, 'README.md')));
    const records = await listWorktrees(repo);
    assert.equal(records.filter(record => record.path === first.path || record.path === second.path).length, 2);
  });

  it('surfaces the failing git command and stderr when an add collides', async t => {
    const repo = makeRepo(t);
    await addWorktree({ repo, runId: 'duplicate' });

    await assert.rejects(
      () => addWorktree({ repo, runId: 'duplicate' }),
      error => {
        assert.match(error.message, /git worktree add -b factory\/duplicate\/task/);
        assert.match(error.message, /already exists/i);
        return true;
      },
    );
  });
});
