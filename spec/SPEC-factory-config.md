# Spec: factory-config — V1

Status: proposed — awaiting human approval
Capability map: [`spec/capability-map.md`](capability-map.md), module id `factory-config`

## Objective

Define the factory as **code**, following the Warp model (`factory.yaml` plus markdown files for
workers, stages, skills and automations). This module builds the loader, schema validator and
change watcher that every later module consumes. It is the foundation: the orchestrator must be
able to ask "what stages exist, who owns each one, and where can each stage go next?" without
parsing YAML itself.

User: the factory engineer (you) editing files in this repository, and the agent processes that
read validated config at run time.

Success in one sentence: `factory.yaml` and its referenced markdown files are the single source
of truth for the factory blueprint, invalid config fails fast with an actionable error, and edits
are picked up without restarting the server.

### Config shape (V1 contract)

```yaml
schemaVersion: v1
name: Gr8r Factory
targetRepo: ../scratch-repo        # local path for V1; URL support deferred
defaultBranch: main
agentDefaults:
  runner: opencode
  model: opencode/go-fast
blueprint:
  worker: foreman
  start: triage
  stages:
    triage:
      worker: builder
      prompt: stages/triage.md
      inputs: [request]
      outputs: [goal, issue, complexity, specNeeded]
      to:
        - stage: spec       # structured rule, evaluated in code
          when: specNeeded == true
        - stage: implement
          when: goal == change && specNeeded == false
        - stage: handoff
          when: otherwise
    spec: { ... }
    implement: { ... }
    review: { ... }
    handoff: { ... to: end }
```

Rules are **structured expressions**, not free text. V1 supports a small grammar:
`field == value`, `field != value`, `&&`, and the terminal `otherwise`. Anything else is a
validation error rather than a silent no-op.

## Tech Stack

- Node.js 22 (matches `.nvmrc` and CI; do not use APIs newer than 22).
- ES modules (`"type": "module"` already set).
- `yaml` npm package for parsing — the only new dependency **for this module**. Express 5 is
  approved for `factory-server` and Playwright for `quality-skills`; approvals are recorded in
  `docs/adr/0002-local-factory-service.md`.
- `node:fs`, `node:path`, `node:test`, `node:assert/strict` from the standard library. No Zod, no test framework, no database.
- The frontend is not migrated to another framework; `factory-ui` later extends it with factory pages (ADR-0002).

## Commands

```bash
npm install                                   # install yaml
npm test                                      # node --test tests/unit/config/*.test.js (new script)
npm run test:factory                          # alias for the factory unit tests
npm run lint                                  # eslint . (existing)
npm run format:check                          # prettier --check . (existing)
npm run build                                 # vite build (existing; must stay green)
node server/config/validate.js --config factory/factory.yaml   # CLI validation of a config dir
```

## Project Structure

```text
factory/                          # the factory definition, versioned in this repo
  factory.yaml                    # blueprint + defaults + target repo
  workers/foreman/worker.md       # frontmatter: description, agentType
  workers/builder/worker.md
  stages/triage.md spec.md implement.md review.md handoff.md
  skills/static-checks/SKILL.md ui-verification/SKILL.md merge-risk/SKILL.md
  automations/manual.md github-issues.md error-monitor.md
  runners/default.yaml
server/config/                    # this module
  load.js                         # reads files → raw objects
  schema.js                       # rule expressions, stage/worker shapes, constants
  validate.js                     # pure validation → issues[], actionable errors
  model.js                        # FactoryConfig class-free model + helpers (nextStage, etc.)
  watch.js                        # debounced fs.watch → config:changed event
  cli.js                          # `validate.js --config ...` entry point
tests/unit/config/                # node:test unit tests
tests/fixtures/config/valid/      # canonical full config
tests/fixtures/config/invalid/    # one fixture per validation failure class
docs/adr/0001-config-format.md    # ADR: YAML config, structured rules, local files
docs/adr/0002-local-factory-service.md  # ADR: Express 5 service, persistence, gates, webhooks
```

## Code Style

Real example of the existing house style (`src/core/store.js`), which the backend mirrors:
named exports, plain functions over classes, 2-space indent, single quotes, semicolons, early
returns, errors surfaced rather than swallowed.

```js
export function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const j = JSON.parse(raw);
      if (j && j.data && j.data.tasks) return j;
    }
  } catch {
    /* storage blocked or corrupt: start from seed data */
  }
  return null;
}
```

Backend equivalent for this module:

```js
export function loadFactoryConfig(root) {
  const { doc, files } = readConfigFiles(root);
  const issues = validate(doc, files);
  if (issues.length) throw new ConfigError(issues);
  return toModel(doc, files);
}
```

Public functions get a one-line JSDoc describing contract and failure mode. Validation errors
include `file`, `field` and a human-readable reason; no silent defaults for required fields.

## Testing Strategy

- Framework: `node:test` + `node:assert/strict`, run by `npm test`.
- Unit tests, one file per concern:
  - `load.test.js` — reads a temp config dir, follows referenced paths, returns raw objects;
    also asserts loading from a different `process.cwd()` resolves `targetRepo` against the config
    root, never against the CWD.
  - `validate.test.js` — table-driven: missing `blueprint.start`, unknown worker, unknown next
    stage, transition cycle, malformed rule expression, duplicate stage id, markdown file missing,
    absolute path in `targetRepo`, secret-like key in config. Each asserts the error names file + field.
  - `model.test.js` — `nextStage(stage, outputs)` resolves the first matching rule, `otherwise`
    is terminal, no match throws, `end` is handled.
  - `watch.test.js` — writes to a temp dir, asserts one debounced `config:changed` event.
- Integration test: load the canonical `factory/factory.yaml` and assert all six stages resolve.
- No numeric coverage gate in V1, but every exported function has at least one test. Browser
  testing is not applicable to this module.

## Boundaries

- **Always:** validate before use; fail closed; keep `schema.js`/`validate.js` pure; cite file and
  field in every error; update this spec before changing the config contract; add a test for each
  new rule.
- **Ask first:** adding dependencies beyond those approved in ADR-0002 (`yaml`, Express 5,
  Playwright); changing the stage set, transition grammar or config file location; moving config out
  of this repo; accepting remote/URL config; changing how model defaults are resolved.
- **Never:** execute code or shell commands from config values; interpolate config strings into
  shell invocations; commit secrets, tokens or machine-specific absolute paths into `factory/`;
  weaken validation to make a broken config pass; resolve `targetRepo` from `process.cwd()`;
  hot-reload config into an in-flight run (watch applies to new runs only).

## Success Criteria

- [ ] `npm test` passes; `npm run lint`, `npm run format:check`, `npm run build` all pass on Node 22.
- [ ] `targetRepo` resolves relative to the config root regardless of the process CWD.
- [ ] `node server/config/validate.js --config factory/factory.yaml` reports success on the
      canonical config and a non-zero exit with per-field errors on each invalid fixture.
- [ ] `loadFactoryConfig()` returns a model with six stages (`triage`, `spec`, `implement`,
      `review`, `handoff`, `end`), worker/prompt resolution and rule evaluation.
- [ ] `nextStage()` selects the first matching rule correctly for each of the three triage
      branches, and throws when no rule matches and no `otherwise` exists.
- [ ] Invalid config never produces a partially usable model.
- [ ] Editing a config file emits exactly one debounced `config:changed` event.
- [ ] ADR `docs/adr/0001-config-format.md` records why YAML + structured rules + local files.

## Out of Scope (Deferred)

- Outer-loop `scorers/` and `benchmarks/` config — V2; needs run artifacts first.
- Remote config fetch, multi-factory / multi-tenant config sets — V2.
- Config editor UI — the `factory-ui` module gets a read-only blueprint viewer.
- YAML anchors, templating, includes beyond explicit file references — unnecessary complexity.
- Hot-swapping config into already-running stages — applies to new runs only.
- Running the factory on multiple target repos — V1 config has one `targetRepo`.

## Open Questions (proposed answers — confirm on approval)

1. Config lives in this repo under `factory/`, with `targetRepo` pointing at a separate scratch
   checkout. **Proposed: yes.** Alternative is a dedicated config repo.
2. One factory config only in V1. **Proposed: yes.**
3. Model defaults are global (`agentDefaults`) with optional per-stage override. **Proposed: yes.**
4. Real `targetRepo` path/URL is supplied when the `orchestrator` module starts; V1 config uses a
   placeholder relative path. **Proposed: yes.**
