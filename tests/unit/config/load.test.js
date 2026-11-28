import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readConfigFiles } from '../../../server/config/load.js';

const fixture = fileURLToPath(new URL('../../fixtures/config/valid', import.meta.url));

describe('readConfigFiles', () => {
  it('parses factory.yaml into a document', () => {
    const { doc } = readConfigFiles(fixture);
    assert.equal(doc.name, 'Fixture Factory');
    assert.equal(doc.blueprint.start, 'handoff');
  });

  it('loads every referenced prompt and worker file', () => {
    const { files } = readConfigFiles(fixture);
    assert.match(files['stages/handoff.md'], /Deliver the PR/);
    assert.match(files['workers/foreman/worker.md'], /orchestrat/);
  });

  it('resolves targetRepo against the config root, not the process cwd', () => {
    const previous = process.cwd();
    process.chdir(os.tmpdir());
    try {
      const { targetRepo } = readConfigFiles(fixture);
      assert.equal(targetRepo, path.resolve(fixture, '../scratch-repo'));
    } finally {
      process.chdir(previous);
    }
  });

  it('reports a missing referenced file with its path', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-config-'));
    fs.copyFileSync(path.join(fixture, 'factory.yaml'), path.join(root, 'factory.yaml'));
    try {
      assert.throws(() => readConfigFiles(root), /stages\/handoff\.md/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
