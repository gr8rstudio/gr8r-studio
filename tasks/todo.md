# Task list — orchestrator (V1)

Plan: `tasks/plan.md` · Spec: `spec/SPEC-orchestrator.md`

---

## Task 1: Append and subscribe to a monotonic event log

**Description:** Implement an append-only NDJSON log with monotonic sequence numbers and in-process
subscription for future SSE consumers.

**Acceptance criteria:**

- [x] Each event has `schemaVersion`, `seq`, `at`, `runId`, `stageId`, `type`, `data`.
- [x] `seq` increases monotonically across restarts; reads return events in order.
- [x] Subscribers receive newly appended events without polling.

**Verification:**

- [x] Tests pass: `node --test tests/unit/orchestrator/events.test.js` (RED confirmed before implementation)
- [x] Build succeeds: `npm run build`
- [x] Manual: the reopen test confirms `seq` continues at 2

**Dependencies:** None

**Files likely touched:**

- `server/orchestrator/events.js`
- `tests/unit/orchestrator/events.test.js`

**Estimated scope:** Small (2 files)

---

## Task 2: Store runs and rebuild state from the log

**Description:** Hold run state in memory, write a derived snapshot atomically, and rebuild it from
the event log when the snapshot is missing or stale.

**Acceptance criteria:**

- [x] Snapshot writes are atomic (temp file + rename) and include `lastSeq`.
- [x] Deleting or truncating the snapshot still rebuilds identical run state from the log.
- [x] Only the orchestrator mutates run state.

**Verification:**

- [x] Tests pass: `node --test tests/unit/orchestrator/store.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: simulate a crash by removing the snapshot and reloading

**Dependencies:** Task 1

**Files likely touched:**

- `server/orchestrator/store.js`
- `tests/unit/orchestrator/store.test.js`

**Estimated scope:** Small (2 files)

---

## Task 3: Manage per-run git worktrees

**Description:** Create and remove isolated worktrees using stable git commands and run-scoped branch
names, with serialised operations.

**Acceptance criteria:**

- [x] `addWorktree()` creates branch `factory/<runId>/<slug>` from the configured default branch.
- [x] Concurrent additions to the same repository do not collide.
- [x] `removeWorktree()` removes the worktree; cancel does not leave stale entries.

**Verification:**

- [x] Tests pass: `node --test tests/unit/orchestrator/worktree.test.js` (RED first, temp git repo)
- [x] Build succeeds: `npm run build`
- [x] Manual: `git worktree list --porcelain` shows no leftovers after the test

**Dependencies:** None

**Files likely touched:**

- `server/orchestrator/worktree.js`
- `tests/unit/orchestrator/worktree.test.js`

**Estimated scope:** Small (2 files)

---

## Task 4: Enforce gates and the concurrency queue

**Description:** Represent human gates and a concurrency-limited queue that releases slots while a
run waits for approval.

**Acceptance criteria:**

- [x] Gate answers are `{ approved, feedback }`; invalid answers are rejected.
- [x] A run awaiting a gate does not occupy a concurrency slot.
- [x] Queued runs start in submission order when a slot frees.

**Verification:**

- [x] Tests pass: `node --test tests/unit/orchestrator/gates.test.js` and `queue.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: trace a queue with two running and one gated run

**Dependencies:** None

**Files likely touched:**

- `server/orchestrator/gates.js`
- `server/orchestrator/queue.js`
- `tests/unit/orchestrator/gates.test.js`
- `tests/unit/orchestrator/queue.test.js`

**Estimated scope:** Medium (4 files)

---

## Checkpoint: Foundations

- [x] Snapshot rebuild from the log matches live state
- [x] Worktrees are unique and removed on cancel

---

## Task 5: Execute blueprint stages through the runner

**Description:** Build each stage prompt from config plus prior structured outputs, call the runner,
validate its output, and apply `nextStage()` to advance the blueprint.

**Acceptance criteria:**

- [ ] Stage prompts include prior stage outputs and the original request as structured data.
- [ ] Structured output is validated against the stage's declared fields.
- [ ] `nextStage()` routing controls transitions, including the spec self-loop.

**Verification:**

- [ ] Tests pass: `node --test tests/unit/orchestrator/engine.test.js` (RED first, fake runner)
- [ ] Build succeeds: `npm run build`
- [ ] Manual: walk the three triage branches with fake outputs

**Dependencies:** Tasks 1, 2, 3, 4

**Files likely touched:**

- `server/orchestrator/engine.js`
- `tests/unit/orchestrator/engine.test.js`

**Estimated scope:** Small (2 files)

---

## Task 6: Add the Factory facade with cancellation

**Description:** Expose `startRun`, `answerGate`, `getRun`, `listRuns`, `cancel` and `subscribe`, wiring
engine, queue, gates, worktrees and event log together.

**Acceptance criteria:**

- [ ] `startRun()` queues a run and returns its id and initial state.
- [ ] `answerGate()` resumes a gated run; `cancel()` aborts the runner and removes the worktree.
- [ ] No facade method can merge, push or deploy.

**Verification:**

- [ ] Tests pass: `node --test tests/unit/orchestrator/factory.test.js` (RED first)
- [ ] Build succeeds: `npm run build`
- [ ] Manual: cancel a fake run and confirm the worktree is gone

**Dependencies:** Task 5

**Files likely touched:**

- `server/orchestrator/index.js`
- `tests/unit/orchestrator/factory.test.js`

**Estimated scope:** Small (2 files)

---

## Checkpoint: Execution

- [ ] A fake-runner run reaches `handoff` with one event per transition
- [ ] Gate waits do not consume a concurrency slot

---

## Task 7: Add the full-loop integration test and persistence ADR

**Description:** Drive a complete run with a fake runner, assert event order and gate behaviour, and
record the persistence/worktree decisions in ADR-0004.

**Acceptance criteria:**

- [ ] Full loop `triage → spec(gate) → implement → review → handoff → end` is asserted.
- [ ] ADR-0004 records event-log-as-source-of-truth and worktree lifecycle.
- [ ] `state/` is gitignored and `npm test` includes the integration test.

**Verification:**

- [ ] `npm test` green
- [ ] `npm run lint && npm run format:check && npm run build` green
- [ ] Manual: `git status` shows no generated state files

**Dependencies:** Task 6

**Files likely touched:**

- `tests/integration/full-loop.test.js`
- `docs/adr/0004-orchestrator-persistence.md`
- `.gitignore`

**Estimated scope:** Small (3 files)

---

## Checkpoint: Complete

- [ ] All success criteria in `spec/SPEC-orchestrator.md` are met
- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the next module (`factory-server`) starts
