# Task list — agent-runner (V1)

Plan: `tasks/plan.md` · Spec: `spec/SPEC-agent-runner.md`

---

## Task 1: Spawn and control a CLI process safely

**Description:** Implement the shared process helper: argv-array spawn, detached process group,
timeout and abort handling, bounded stdout/stderr, and line-by-line events.

**Acceptance criteria:**

- [x] Spawn uses an argv array and never a shell string.
- [x] Timeout or abort kills the whole process group; no child survives.
- [x] Output beyond the byte limit is truncated with an explicit marker.

**Verification:**

- [x] Tests pass: `node --test tests/unit/runners/process.test.js` (RED confirmed before implementation)
- [x] Build succeeds: `npm run build`
- [x] Manual: the timeout test asserts the spawned child's PID is gone after the kill

**Dependencies:** None

**Files likely touched:**

- `server/runners/process.js`
- `tests/unit/runners/process.test.js`
- `tests/fixtures/runners/long-running.mjs`

**Estimated scope:** Small (3 files)

---

## Task 2: Parse and validate structured output

**Description:** Parse JSON or fenced YAML from agent text and validate it against the minimal
JSON Schema subset used by stage prompts.

**Acceptance criteria:**

- [x] Valid JSON and valid fenced YAML return the parsed object.
- [x] Missing required fields, wrong types and unknown enum values throw `StructuredOutputError`.
- [x] Invalid output never returns a partial object.

**Verification:**

- [x] Tests pass: `node --test tests/unit/runners/structured.test.js` (RED confirmed by author, re-run by integrator)
- [x] Build succeeds: `npm run build`
- [x] Manual: stage prompts use fenced YAML blocks, which the parser accepts

**Dependencies:** None

**Files likely touched:**

- `server/runners/structured.js`
- `tests/unit/runners/structured.test.js`

**Estimated scope:** Small (2 files)

---

## Task 3: Normalise usage and events

**Description:** Map each CLI's output metadata into the shared result shape, including token
counts and `costUsd: null` when no cost is reported.

**Acceptance criteria:**

- [x] All three fixture shapes map to `{ inputTokens, outputTokens, cachedInputTokens, costUsd }`.
- [x] Missing cost becomes `null`; no price is inferred.
- [x] Streaming events keep a common `{ type, at, data }` shape.

**Verification:**

- [x] Tests pass: `node --test tests/unit/runners/normalize.test.js` (RED confirmed by author, re-run by integrator)
- [x] Build succeeds: `npm run build`
- [x] Manual: the three fixture mappings are asserted side by side in the test suite

**Dependencies:** None

**Files likely touched:**

- `server/runners/normalize.js`
- `tests/unit/runners/normalize.test.js`
- `tests/fixtures/runners/opencode.json`
- `tests/fixtures/runners/claude.json`
- `tests/fixtures/runners/codex.jsonl`

**Estimated scope:** Medium (5 files)

---

## Checkpoint: Foundation

- [x] Process leaks are impossible under timeout/abort (test asserts no child remains)
- [x] Structured output is never partially returned

---

## Task 4: Add the runner registry, opencode adapter and doctor

**Description:** Register adapters behind `createRunner(name)` and add `opencode run --format json`
plus an availability doctor command.

**Acceptance criteria:**

- [x] `createRunner('opencode')` returns an adapter with the shared `run()` shape.
- [x] argv includes `--format json`, optional `--model`/`--agent`, and no permission bypass when
      mode is `read`.
- [x] `doctor.js` reports availability/version without starting a session.

**Verification:**

- [x] Tests pass: `node --test tests/unit/runners/opencode.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: `node server/runners/doctor.js` lists opencode as installed

**Dependencies:** Tasks 1, 2, 3

**Files likely touched:**

- `server/runners/index.js`
- `server/runners/opencode.js`
- `server/runners/doctor.js`
- `tests/unit/runners/opencode.test.js`

**Estimated scope:** Medium (4 files)

---

## Task 5: Add the Claude adapter

**Description:** Implement `claude -p --output-format json` with `--json-schema` when a schema is
supplied, and fixture-based tests for argv and normalised output.

**Acceptance criteria:**

- [x] Print mode is used; `--json-schema` is passed only with a schema.
- [x] `mode: 'read'` maps to restrictive tool flags; no permission-bypass flag appears.
- [x] Fixture output normalises to the shared result shape.

**Verification:**

- [x] Tests pass: `node --test tests/unit/runners/claude.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: inspect `claude --help` to confirm documented flags

**Dependencies:** Task 4 (can run in parallel with Task 6)

**Files likely touched:**

- `server/runners/claude.js`
- `tests/unit/runners/claude.test.js`

**Estimated scope:** Small (2 files)

---

## Task 6: Add the Codex adapter

**Description:** Implement `codex exec --json` with `--output-schema` and `workspace-write`
sandbox. Verification is fixture-only because the local binary is broken.

**Acceptance criteria:**

- [x] JSONL events are parsed; final message and `turn.completed.usage` are captured.
- [x] `mode: 'read'` maps to the default read-only sandbox; no danger-full-access flag.
- [x] The broken-binary limitation is recorded in the ADR and doctor output.

**Verification:**

- [x] Tests pass: `node --test tests/unit/runners/codex.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: confirm live Codex execution is blocked by the local binary error

**Dependencies:** Task 4 (can run in parallel with Task 5)

**Files likely touched:**

- `server/runners/codex.js`
- `tests/unit/runners/codex.test.js`

**Estimated scope:** Small (2 files)

---

## Checkpoint: Adapters

- [x] All three adapters return the same result shape from fixtures
- [x] No shell strings or permission-bypass flags in any argv

---

## Task 7: Record the interface ADR and verify integration

**Description:** Write ADR-0003, add the `runners:doctor` npm script, and run an integration test
that creates each adapter and exercises the shared contract with fixtures.

**Acceptance criteria:**

- [x] ADR-0003 records the interface, argv-array rule, process-group rule and rejected alternatives.
- [x] `npm run runners:doctor` works and exits non-zero when no adapter is installed.
- [x] Integration test asserts all adapters expose `run()` and produce normalised results.

**Verification:**

- [x] `npm test` green
- [x] `npm run lint && npm run format:check && npm run build` green
- [x] Manual: `npm run runners:doctor` output matches the ADR

**Dependencies:** Tasks 4, 5, 6

**Files likely touched:**

- `docs/adr/0003-agent-runner-interface.md`
- `package.json`
- `tests/integration/runners.test.js`

**Estimated scope:** Small (3 files)

---

## Checkpoint: Complete

- [x] All success criteria in `spec/SPEC-agent-runner.md` are met
- [x] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the next module (`orchestrator`) starts
