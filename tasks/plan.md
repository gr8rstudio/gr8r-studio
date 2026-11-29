# Implementation Plan: agent-runner (V1)

Source spec: `spec/SPEC-agent-runner.md`
Previous module plan: `tasks/plan-factory-config.md` (complete, archived)

## Overview

Build the single `AgentRunner` interface and three local CLI adapters (`opencode`, `claude`,
`codex`) so the orchestrator can run a stage without knowing which agent is installed. This module
owns process invocation, permission mapping, structured-output parsing and usage normalisation. It
does not own worktrees, branches, PRs, queues or gates.

## Architecture Decisions

- One `run()` contract; adapters translate to each CLI's non-interactive mode.
- Spawn with argv arrays only — no shell — and a detached process group killed on timeout/abort.
- Structured output is validated before it is returned; invalid output throws, no partial result.
- Usage is normalised to `{ inputTokens, outputTokens, cachedInputTokens, costUsd }`; absent cost
  is `null`, never guessed.
- Tests use fake CLI executables and canned fixtures; no API keys or network in CI.
- The Codex adapter is implemented from official docs but verified only with fixtures because the
  local binary is broken.

## Dependency Graph

```text
Task 1: process lifecycle ─┐
Task 2: structured output ─┼── Task 4: registry + opencode + doctor
Task 3: normalisation ─────┘        │
                                    ├── Task 5: claude adapter
                                    └── Task 6: codex adapter
                                              │
                                    Task 7: ADR + integration + script
```

Tasks 1–3 are independent and may run in parallel. Tasks 5 and 6 are independent after Task 4.

## Task List

### Phase 1: Foundation

- [ ] Task 1: Spawn and control a CLI process safely
- [ ] Task 2: Parse and validate structured output
- [ ] Task 3: Normalise usage and events

### Checkpoint: Foundation

- [ ] Process leaks are impossible under timeout/abort (test asserts no child remains)
- [ ] Structured output is never partially returned

### Phase 2: Adapters

- [ ] Task 4: Add the runner registry, opencode adapter and doctor
- [ ] Task 5: Add the Claude adapter
- [ ] Task 6: Add the Codex adapter

### Checkpoint: Adapters

- [ ] All three adapters return the same result shape from fixtures
- [ ] No shell strings or permission-bypass flags in any argv

### Phase 3: Closure

- [ ] Task 7: Record the interface ADR and verify integration

### Checkpoint: Complete

- [ ] All success criteria in `spec/SPEC-agent-runner.md` are met
- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the next module (`orchestrator`) starts

## Risks and Mitigations

| Risk                              | Impact                         | Mitigation                                                     |
| --------------------------------- | ------------------------------ | -------------------------------------------------------------- |
| CLI flags change between versions | High — adapters silently break | Verify with `--help` and official docs; fixture tests pin argv |
| Orphaned child processes          | High — worktrees stay locked   | Detached process group, kill group, regression test            |
| Structured output shape drift     | Medium — runs misroute         | Strict validation, no fallback to partial data                 |
| Codex binary broken locally       | Medium — no live verification  | Fixture-only adapter, documented blocker                       |
| Usage fields absent               | Low — cost reporting wrong     | `costUsd: null`, never infer prices                            |

## Open Questions

- Minimal in-module JSON Schema validator vs `ajv` — approved proposal: minimal for V1.
- Verify `opencode/go-fast` with `opencode models` before a live smoke run.
- Fresh invocations rather than CLI session resumption in V1.

## Parallelization Opportunities

Safe in parallel: Tasks 1, 2 and 3 (distinct files, fixed interface). After Task 4: Tasks 5 and 6.
Task 7 follows all adapters.
