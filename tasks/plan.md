# Implementation Plan: factory-config (V1)

Source spec: `spec/SPEC-factory-config.md`

## Overview

Build the config-as-code foundation of the Gr8r Factory: a YAML blueprint plus markdown
workers/stages/skills/automations, a pure fail-closed validator, a CWD-independent loader with a
typed model for rule evaluation, a debounced change watcher, and a CLI validator. No UI, no agent
execution, no orchestration in this module. The frontend is not migrated to another framework
(see `docs/adr/0002-local-factory-service.md`).

## Architecture Decisions

- YAML parsed with `yaml`, validated by pure functions, then converted to a class-free model;
  invalid config never produces a partially usable model.
- Transition rules are a small structured grammar (`==`, `!=`, `&&`, `otherwise`) evaluated in
  code, not free text judged by an LLM. Unknown syntax is a validation error.
- `targetRepo` stays relative in the file and is resolved against the config root in memory, so
  the service behaves the same regardless of process CWD.
- Node 22 matches `.nvmrc` and CI; `node:test` + `node:assert/strict` avoid a new test framework.
- Hot reload applies to new runs only; in-flight stages never see a changed definition.
- ESLint must grant Node globals to `server/**/*.js` before server code lands, or CI goes red.

## Dependency Graph

```text
Task 1: loader + fixtures
        │
Task 2: rule grammar + model  ←── schema contract
        │
Task 3: validator (fail-closed)
        │
        ├── Task 4: factory.yaml + workers
        │       │
        │       └── Task 5: stage prompts
        │               │
        │               ├── Task 6: skills
        │               └── Task 7: automations + runner
        │
        ├── Task 8: watcher + CLI
        └── Task 9: tooling + integration + ADR
```

Tasks 4–7 are independent of each other once Task 3 is done and may run in parallel. Tasks 1–3 are
sequential; Task 9 follows the canonical config tasks.

## Task List

### Phase 1: Foundation

- [ ] Task 1: Load a YAML config file from a config root
- [ ] Task 2: Implement structured rules and the stage model
- [ ] Task 3: Fail closed with field-level validation

### Checkpoint: Foundation

- [ ] `npm test` and `npm run lint` green
- [ ] A minimal config loads from a temp directory, including from a different CWD
- [ ] Invalid config produces zero model output

### Phase 2: Canonical definition

- [ ] Task 4: Write factory.yaml and worker definitions
- [ ] Task 5: Write stage prompts
- [ ] Task 6: Write quality skills
- [ ] Task 7: Write automations and runner config

### Checkpoint: Canonical definition

- [ ] `factory/factory.yaml` validates with zero issues
- [ ] All referenced markdown files resolve
- [ ] Six stages are reachable from `start` and `end` is terminal

### Phase 3: Operations and integration

- [ ] Task 8: Watch config changes and add the validate CLI
- [ ] Task 9: Wire tooling, ADR and full-suite verification

### Checkpoint: Complete

- [ ] All success criteria in the spec are met
- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the next module (`agent-runner`) starts

## Risks and Mitigations

| Risk                                     | Impact                                 | Mitigation                                                             |
| ---------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------- |
| Blueprint contract changes mid-build     | High — downstream modules depend on it | ADR-0001 + spec gate; any change updates spec first                    |
| `fs.watch` fires duplicate/missed events | Medium — reload storms or stale config | Debounce, tests with temp dirs, document platform limits               |
| YAML parser accepts unexpected shapes    | Medium — silent misrouting             | Table-driven invalid fixtures, strict validation, no implicit defaults |
| Absolute local paths leak into config    | Medium — machine-specific repo         | Validator rejects absolute paths; loader resolves in memory only       |
| Node version drift (22 vs 24)            | Low — APIs unavailable in CI           | Keep code to Node 22; CI uses `.nvmrc`                                 |

## Open Questions

- Per-stage model overrides: are they needed in V1, or is `agentDefaults` plus prompt file enough?
  Default in spec: global defaults with optional per-stage override.
- Real scratch-repo path/URL: supplied when `orchestrator` starts; config uses a placeholder.
- Do we need more than one factory config set? Default in spec: one.

## Parallelization Opportunities

Safe in parallel after Task 3: Tasks 4, 5, 6, 7 (distinct config files sharing a fixed schema) and
Task 8 (watcher/CLI). Sequential: Tasks 1 → 2 → 3, then Task 9 after the canonical files exist.
