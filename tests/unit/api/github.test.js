import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import { createGithub } from '../../../server/api/github.js';

const REPO = '/tmp/opencode/factory-repo';
const FORBIDDEN = ['merge', 'push', 'close', 'create', 'danger'];

function recorder(result = { stdout: '', stderr: '', exitCode: 0 }) {
  const calls = [];
  const execute = async (argv, options) => {
    calls.push({ argv, options });
    return typeof result === 'function' ? result(argv, options) : result;
  };
  return { calls, execute };
}

function assertSafeArgv(calls) {
  for (const { argv } of calls) {
    for (const token of argv) {
      assert.ok(!FORBIDDEN.includes(token), `forbidden subcommand "${token}" in: ${argv.join(' ')}`);
    }
  }
}

describe('createGithub', () => {
  it('exposes the three adapter methods without running gh', () => {
    const { calls, execute } = recorder();
    const gh = createGithub({ execute, repo: REPO });
    assert.deepEqual(Object.keys(gh).sort(), ['adoptPr', 'commentIssue', 'listIssues']);
    assert.equal(calls.length, 0);
  });

  it('lists issues with the documented argv and returns parsed JSON', async () => {
    const issues = [
      { number: 12, title: 'Fix bug', url: 'https://github.com/acme/widgets/issues/12' },
      { number: 13, title: 'Add thing', url: 'https://github.com/acme/widgets/issues/13' },
    ];
    const { calls, execute } = recorder({ stdout: `${JSON.stringify(issues)}\n`, stderr: '', exitCode: 0 });
    const gh = createGithub({ execute, repo: REPO });

    assert.deepEqual(await gh.listIssues(), issues);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].argv, ['gh', 'issue', 'list', '--label', 'factory', '--state', 'open', '--json', 'number,title,url']);
    assert.equal(calls[0].options.cwd, REPO);
    assertSafeArgv(calls);
  });

  it('honors label and state overrides', async () => {
    const { calls, execute } = recorder({ stdout: '[]', stderr: '', exitCode: 0 });
    const gh = createGithub({ execute });

    assert.deepEqual(await gh.listIssues({ label: 'needs-review', state: 'all' }), []);
    assert.deepEqual(calls[0].argv, ['gh', 'issue', 'list', '--label', 'needs-review', '--state', 'all', '--json', 'number,title,url']);
    assertSafeArgv(calls);
  });

  it('treats blank list output as an empty array', async () => {
    const { execute } = recorder({ stdout: '  \n', stderr: '', exitCode: 0 });
    const gh = createGithub({ execute });
    assert.deepEqual(await gh.listIssues(), []);
  });

  it('rejects non-array JSON with an error naming the argv', async () => {
    const { execute } = recorder({ stdout: '{"number":1}', stderr: '', exitCode: 0 });
    const gh = createGithub({ execute });

    await assert.rejects(gh.listIssues(), error => {
      assert.match(error.message, /gh issue list --label factory --state open --json number,title,url/);
      return true;
    });
  });

  it('comments via a temp --body-file, deletes it, and keeps the body out of argv', async () => {
    const body = 'ship it; $(echo pwned) `whoami` "quoted"';
    let seenPath = null;
    let seenBody = null;
    const { calls, execute } = recorder(argv => {
      const index = argv.indexOf('--body-file');
      assert.notEqual(index, -1);
      seenPath = argv[index + 1];
      assert.ok(existsSync(seenPath), 'temp file exists while gh runs');
      seenBody = readFileSync(seenPath, 'utf8');
      return { stdout: '', stderr: '', exitCode: 0 };
    });
    const gh = createGithub({ execute, repo: REPO });

    await gh.commentIssue(42, body);

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].argv.slice(0, 4), ['gh', 'issue', 'comment', '42']);
    assert.equal(calls[0].argv[4], '--body-file');
    assert.equal(seenBody, body);
    assert.equal(existsSync(seenPath), false, 'temp file removed in finally');
    assert.ok(!calls[0].argv.join(' ').includes('pwned'), 'body is data, never part of argv');
    assertSafeArgv(calls);
  });

  it('removes the temp body file even when the runner rejects', async () => {
    let seenPath = null;
    const { execute } = recorder(argv => {
      seenPath = argv[argv.indexOf('--body-file') + 1];
      throw new Error('runner exploded');
    });
    const gh = createGithub({ execute });

    await assert.rejects(gh.commentIssue(7, 'body'), error => {
      assert.match(error.message, /gh issue comment 7 --body-file/);
      assert.match(error.message, /runner exploded/);
      return true;
    });
    assert.ok(seenPath);
    assert.equal(existsSync(seenPath), false);
  });

  it('reports the failing argv and stderr on a non-zero exit', async () => {
    const { execute } = recorder({ stdout: '', stderr: 'not authorized: gh auth login required', exitCode: 1 });
    const gh = createGithub({ execute });

    await assert.rejects(gh.listIssues(), error => {
      assert.match(error.message, /gh issue list --label factory --state open --json number,title,url/);
      assert.match(error.message, /not authorized: gh auth login required/);
      return true;
    });
  });

  it('adopts a PR URL without invoking gh', () => {
    const { calls, execute } = recorder();
    const gh = createGithub({ execute, repo: REPO });
    const url = 'https://github.com/acme/widgets/pull/321';

    assert.deepEqual(gh.adoptPr(url), { url, number: 321 });
    assert.equal(calls.length, 0);
  });

  it('rejects malformed PR URLs without invoking gh', () => {
    const { calls, execute } = recorder();
    const gh = createGithub({ execute });

    for (const url of [
      'https://example.com/acme/widgets/pull/1',
      'https://github.com/acme/widgets/issues/1',
      'https://github.com/acme/widgets/pull/not-a-number',
      '',
    ]) {
      assert.throws(() => gh.adoptPr(url), /invalid pull request url/i);
    }
    assert.equal(calls.length, 0);
  });

  it('never emits merge, push, close, create or danger subcommands', async () => {
    const { calls, execute } = recorder({ stdout: '[]', stderr: '', exitCode: 0 });
    const gh = createGithub({ execute, repo: REPO });

    await gh.listIssues();
    await gh.listIssues({ label: 'needs-review', state: 'all' });
    await gh.commentIssue(9, 'danger: please merge and push, then close it');
    gh.adoptPr('https://github.com/acme/widgets/pull/9');

    assert.ok(calls.length >= 3);
    assertSafeArgv(calls);
  });
});
