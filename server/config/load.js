import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

/** Collect the markdown files referenced by a parsed factory document. */
function referencedFiles(doc) {
  const refs = new Set();
  const stages = doc?.blueprint?.stages || {};
  for (const stage of Object.values(stages)) {
    if (typeof stage?.prompt === 'string') refs.add(stage.prompt);
  }
  const workers = new Set();
  if (typeof doc?.blueprint?.worker === 'string') workers.add(doc.blueprint.worker);
  for (const stage of Object.values(stages)) {
    if (typeof stage?.worker === 'string') workers.add(stage.worker);
  }
  for (const id of workers) refs.add(path.posix.join('workers', id, 'worker.md'));
  return [...refs];
}

/**
 * Read a factory config directory into raw objects.
 * Resolves targetRepo against the config root, never against process.cwd().
 * Throws with the offending path when a referenced file is missing or escapes the root.
 */
export function readConfigFiles(root) {
  const dir = path.resolve(root);
  const text = fs.readFileSync(path.join(dir, 'factory.yaml'), 'utf8');
  const doc = parse(text);
  const files = {};
  for (const rel of referencedFiles(doc)) {
    const abs = path.resolve(dir, rel);
    if (abs !== dir && !abs.startsWith(dir + path.sep)) {
      throw new Error(`factory config: referenced file escapes config root: ${rel}`);
    }
    if (!fs.existsSync(abs)) {
      throw new Error(`factory config: referenced file not found: ${rel} (${abs})`);
    }
    files[rel] = fs.readFileSync(abs, 'utf8');
  }
  return {
    root: dir,
    doc,
    files,
    targetRepo: typeof doc?.targetRepo === 'string' ? path.resolve(dir, doc.targetRepo) : null,
  };
}
