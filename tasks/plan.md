# Implementation Plan: orchestrator (V1)

Source spec: `spec/SPEC-orchestrator.md`
Previous module plan: `tasks/plan-agent-runner.md` (complete, archived)

## Overview

Build the component that owns a run end to end: create an isolated git worktree, execute blueprint
stages through `agent-runner`, enforce the spec gate, limit concurrency, and persist an append-only
event log with an atomically rebuilt snapshot. HTTP/SSE, UI and GitHub automation come later.

## Architecture Decisions

- The NDJSON event log is the source of truth; the JSON snapshot is a derived cache with `lastSeq`.
- One worktree per run, branch `factory/<runId>/<slug>`; worktree operations are serialised.
- The orchestrator is the only component allowed to create/remove worktrees.
- Gates release their concurrency slot while waiting for a human answer.
- All external commands use argv arrays; no merge, push, deploy or force-remove without an explicit
  recorded flag.
- The stage engine depends only on the validated config model and the `AgentRunner` interface, so
  fake runners suffice for tests.

## Dependency Graph

```text
Task 1: event log ──→ Task 2: run store/snapshot ─┐
Task 3: worktree lifecycle ────────────────────────┼── Task 5: stage engine
Task 4: gates + queue ─────────────────────────────┘        │
                                                          Task 6: factory facade
                                                                  │
                                                          Task 7: integration + ADR
```

Tasks 1, 3 and 4 are independent; Task 2 follows Task 1. Tasks 5, 6 and 7 are sequential.

## Task List

### Phase 1: Foundations

- [ ] Task 1: Append and subscribe to a monotonic event log
- [ ] Task 2: Store runs and rebuild state from the log
- [ ] Task 3: Manage per-run git worktrees
- [ ] Task 4: Enforce gates and the concurrency queue

### Checkpoint: Foundations

- [ ] Snapshot rebuild from the log matches live state
- [ ] Worktrees are unique and removed on cancel

### Phase 2: Execution

- [ ] Task 5: Execute blueprint stages through the runner
- [ ] Task 6: Add the Factory facade with cancellation

### Checkpoint: Execution

- [ ] A fake-runner run reaches `handoff` with one event per transition
- [ ] Gate waits do not consume a concurrency slot

### Phase 3: Closure

- [ ] Task 7: Add the full-loop integration test and persistence ADR

### Checkpoint: Complete

- [ ] All success criteria in `spec/SPEC-orchestrator.md` are met
- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the next module (`factory-server`) starts

## Risks and Mitigations

| Risk                                         | Impact                          | Mitigation                                                       |
| -------------------------------------------- | ------------------------------- | ---------------------------------------------------------------- |
| Worktree collisions between parallel runs    | High — wrong branch checked out | Run-scoped branch names + serialised add/remove                  |
| Event log and snapshot diverge after a crash | High — replay gives wrong state | Log is source of truth; atomic snapshot; rebuild test            |
| Gate occupies a concurrency slot forever     | Medium — queue stalls           | Queue releases slot on `awaiting_gate`; regression test          |
| No real scratch repository                   | Medium — no live run possible   | Tests use temporary git repos; live run needs user path          |
| Accidental merge/push from a stage           | High — violates human gate      | No such command in code; test asserts construction never happens |

## Open Questions

- Real scratch repo path must be supplied before a live run; tests are self-contained.
- Gate answers are `{ approved, feedback }`.
- Runs end at PR handoff; humans merge outside the factory.

## Parallelization Opportunities

Safe in parallel: Tasks 1, 3 and 4 (distinct files and interfaces). Task 2 follows Task 1.
Tasks 5 → 6 → 7 are sequential.
