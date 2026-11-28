# Task list — factory-config (V1)

Plan: `tasks/plan.md` · Spec: `spec/SPEC-factory-config.md`

---

## Task 1: Load a YAML config file from a config root

**Description:** Read `factory.yaml` and the markdown files it references from a config directory,
returning raw objects plus file paths. Resolve `targetRepo` against the config root, never CWD.

**Acceptance criteria:**

- [x] `readConfigFiles(root)` returns the parsed YAML document and referenced file contents.
- [x] Loading from a different `process.cwd()` resolves `targetRepo` identically.
- [x] A missing referenced file is reported with its path.

**Verification:**

- [x] Tests pass: `node --test tests/unit/config/load.test.js` (RED confirmed before implementation)
- [x] Build succeeds: `npm run build`
- [x] Manual: loaded the fixture after `process.chdir(os.tmpdir())` and confirmed the same path

**Dependencies:** None

**Files likely touched:**

- `server/config/load.js`
- `tests/unit/config/load.test.js`
- `tests/fixtures/config/valid/factory.yaml`

**Estimated scope:** Small (3 files)

---

## Task 2: Implement structured rules and the stage model

**Description:** Define the rule grammar (`==`, `!=`, `&&`, `otherwise`) and a model with
`nextStage(stage, outputs)` that resolves the first matching transition.

**Acceptance criteria:**

- [x] All supported operators parse into objects; unsupported syntax throws with condition number.
- [x] `nextStage()` returns the first matching stage, handles `end`, and throws with no match and
      no `otherwise`.
- [x] Rules are data only — no `eval`, `new Function`, or shell interpolation.

**Verification:**

- [x] Tests pass: `node --test tests/unit/config/model.test.js` (RED confirmed before implementation)
- [x] Build succeeds: `npm run build`
- [x] Manual: the three triage branches are asserted with sample outputs in the test suite

**Dependencies:** Task 1

**Files likely touched:**

- `server/config/schema.js`
- `server/config/model.js`
- `tests/unit/config/model.test.js`

**Estimated scope:** Medium (3 files)

---

## Task 3: Fail closed with field-level validation

**Description:** Implement the pure validator and `ConfigError` so invalid config never yields a
usable model. Every issue names the file and field.

**Acceptance criteria:**

- [x] Rejects: missing `blueprint.start`, unknown worker, unknown/missing next stage, transition
      cycles, malformed rule, duplicate stage id, missing markdown file, absolute `targetRepo`.
- [x] Valid fixture produces zero issues; invalid fixtures produce non-zero issues with file+field.
- [x] `loadFactoryConfig()` throws before any model object is returned.

**Verification:**

- [x] Tests pass: `node --test tests/unit/config/validate.test.js` (table-driven, RED confirmed)
- [x] Build succeeds: `npm run build`
- [x] Manual: corrupt a fixture field and confirm the error names it

**Dependencies:** Task 2

**Files likely touched:**

- `server/config/validate.js`
- `tests/unit/config/validate.test.js`
- `tests/fixtures/config/invalid/` (one fixture per failure class)

**Estimated scope:** Medium (3 groups)

---

## Checkpoint: Foundation

- [x] `npm test` and `npm run lint` green
- [x] A minimal config loads from a temp directory, including from a different CWD
- [x] Invalid config produces zero model output

---

## Task 4: Write factory.yaml and worker definitions

**Description:** Author the canonical six-stage blueprint and the foreman/builder worker files
using the validated schema and structured rules.

**Acceptance criteria:**

- [x] Blueprint stages: `triage`, `spec`, `implement`, `review`, `handoff`, `end`.
- [x] Triage has three structured branches; spec loops back on feedback.
- [x] Worker files carry `description` and `agentType` frontmatter.

**Verification:**

- [x] Validation CLI reports zero issues on `factory/factory.yaml`
- [x] `npm test` green
- [x] Manual: read the blueprint and confirm every branch terminates

**Dependencies:** Task 3

**Files likely touched:**

- `factory/factory.yaml`
- `factory/workers/foreman/worker.md`
- `factory/workers/builder/worker.md`

**Estimated scope:** Small (3 files)

---

## Task 5: Write stage prompts

**Description:** Author the five stage prompt files. Triage classifies and assesses ambiguity;
spec interviews and writes a draft before implementation; implement verifies; review assesses
risk; handoff reports the PR.

**Acceptance criteria:**

- [x] Every stage has a prompt file referenced by `factory.yaml`.
- [x] Spec states no implementation before written approval.
- [x] Review prompt covers alignment, impact, verification, rollback, error detection.

**Verification:**

- [x] Validation CLI resolves all prompt references
- [x] `npm test` green
- [x] Manual: check each stage's prompt for its output fields

**Dependencies:** Task 4

**Files likely touched:**

- `factory/stages/triage.md`
- `factory/stages/spec.md`
- `factory/stages/implement.md`
- `factory/stages/review.md`
- `factory/stages/handoff.md`

**Estimated scope:** Medium (5 files)

---

## Task 6: Write quality skills

**Description:** Author the three builder-consumed skills: static checks, UI verification via
Playwright, and merge-risk scoring.

**Acceptance criteria:**

- [x] Each skill has `name` and `description` frontmatter.
- [x] Merge-risk defines five categories, verdict weights and low/medium/high thresholds.
- [x] UI verification states that media is never committed to the branch.

**Verification:**

- [x] Validation CLI reports zero issues
- [x] `npm test` green
- [x] Manual: confirm skills are referenced from stage prompts where applicable

**Dependencies:** Task 3 (can run in parallel with Tasks 5 and 7)

**Files likely touched:**

- `factory/skills/static-checks/SKILL.md`
- `factory/skills/ui-verification/SKILL.md`
- `factory/skills/merge-risk/SKILL.md`

**Estimated scope:** Small (3 files)

---

## Task 7: Write automations and runner config

**Description:** Author the three automation definitions and the default runner config. Triggers
are data; payloads are untrusted.

**Acceptance criteria:**

- [x] Manual, GitHub-issues and error-monitor automations have trigger definitions.
- [x] Error-monitor prompt treats payload text as data, never instructions.
- [x] Runner config is valid YAML and referenced by `agentDefaults`.

**Verification:**

- [x] Validation CLI reports zero issues
- [x] `npm test` green
- [x] Manual: confirm the error-monitor automation has no executable payload interpolation

**Dependencies:** Task 3 (can run in parallel with Tasks 5 and 6)

**Files likely touched:**

- `factory/automations/manual.md`
- `factory/automations/github-issues.md`
- `factory/automations/error-monitor.md`
- `factory/runners/default.yaml`

**Estimated scope:** Small (4 files)

---

## Checkpoint: Canonical definition

- [x] `factory/factory.yaml` validates with zero issues
- [x] All referenced markdown files resolve
- [x] Six stages are reachable from `start` and `end` is terminal

---

## Task 8: Watch config changes and add the validate CLI

**Description:** Add a debounced watcher emitting one `config:changed` event per edit burst, and a
CLI that validates a config directory with useful exit codes and messages.

**Acceptance criteria:**

- [x] One event for several writes within the debounce window.
- [x] CLI exits 0 on valid config, non-zero on invalid config with file+field errors.
- [x] Watch applies to new runs only (documented in code comment, no in-flight mutation API).

**Verification:**

- [x] Tests pass: `npm test -- tests/unit/config/watch.test.js` (RED first)
- [x] `node server/config/cli.js --config factory/factory.yaml` exits 0
- [x] Manual: edit a file repeatedly and count emitted events

**Dependencies:** Tasks 4–7 (needs canonical config for CLI smoke test)

**Files likely touched:**

- `server/config/watch.js`
- `server/config/cli.js`
- `tests/unit/config/watch.test.js`

**Estimated scope:** Small (3 files)

---

## Task 9: Wire tooling, ADR and full-suite verification

**Description:** Add npm scripts, Node globals for server files in ESLint, the config-format ADR,
and an integration test that loads the canonical config from the repo root. Node globals for
`server/**/*.js` and `tests/**/*.js`, plus ignoring `.opencode/**`, were already added in Task 1 to
keep CI green; verify rather than re-add them.

**Acceptance criteria:**

- [x] `npm test`, `test:factory`, `lint`, `format:check`, `build` scripts work on Node 22.
- [x] `eslint.config.js` grants Node globals to `server/**/*.js` without weakening browser files.
- [x] `docs/adr/0001-config-format.md` records why YAML, structured rules and local files.
- [x] Integration test loads all six stages from the canonical config.

**Verification:**

- [x] `npm test` green
- [x] `npm run lint && npm run format:check && npm run build` green
- [x] Manual: `node --version` is 22 and CI config uses `.nvmrc`

**Dependencies:** Tasks 4–8

**Files likely touched:**

- `package.json`
- `eslint.config.js`
- `docs/adr/0001-config-format.md`
- `tests/integration/canonical-config.test.js`

**Estimated scope:** Medium (4 files)

---

## Checkpoint: Complete

- [x] All success criteria in `spec/SPEC-factory-config.md` are met
- [x] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [x] Human review before the next module (`agent-runner`) starts
