# Spec: orchestrator — V1

Status: proposed — awaiting human approval
Capability map: [`spec/capability-map.md`](capability-map.md), module id `orchestrator`

## Objective

Take a work request and the validated factory config, create an isolated git worktree, drive the
blueprint stage by stage through `agent-runner`, enforce human gates, and persist an append-only
event log that later modules (API, UI, scoring) can read. The orchestrator is the only component
allowed to create/remove worktrees, hold a run's state, and decide when a stage may advance.

User: the `factory-server` module (which will expose runs over HTTP/SSE) and the factory engineer
watching a run. Success in one sentence: a request travels from `triage` to a draft PR handoff with
the right human gates, without leaking worktrees or losing the ability to replay what happened.

### Run lifecycle

```text
queued → running(stage) → awaiting_gate(answer) → running(next stage) → done
                                                                   ↘ failed → cancelled
```

- A run owns exactly one worktree on branch `factory/<runId>/<slug>`, created from
  `blueprint.defaultBranch` (or config `defaultBranch`).
- Each stage receives the previous stages' structured outputs as inputs; its prompt is the config's
  prompt file plus those inputs.
- Stage output is parsed with the runner's structured-output support against the stage's declared
  output fields, then `nextStage(model, stageId, outputs)` decides the next stage.
- `spec` is a gate: the run waits for `answerGate(runId, { approved, feedback })`; approval advances
  to `implement`, feedback stays on `spec`. The gate does not occupy a concurrency slot.
- `handoff` produces the PR report and ends the run. Merging is always a human action outside the
  factory. No auto-merge, no deploy.

## Tech Stack

- Node.js 22 (matches `.nvmrc` and CI), ES modules, no new runtime dependencies.
- Git via argv arrays through the existing `runProcess` helper; `git worktree add -b <branch> <path>
  <commit-ish>`, `git worktree remove <path>`, `git worktree list --porcelain`.
- Persistence: append-only NDJSON log plus a derived JSON snapshot written atomically (temp file +
  rename). No database server.
- `node:events` for in-process subscriptions; `node:crypto.randomUUID()` for run ids.
- Tests: `node:test` + `node:assert/strict`, temporary git repositories created in tests.

## Commands

```bash
npm test                                   # all unit + integration suites
npm run factory:validate                   # validate the blueprint before a run
npm run lint
npm run format:check
npm run build
```

## Project Structure

```text
server/orchestrator/
  index.js       # Factory: startRun, answerGate, getRun, listRuns, cancel, subscribe
  engine.js      # stage execution; builds prompts, calls runner, applies nextStage()
  worktree.js    # add/remove/list, unique branch names, serialised operations
  events.js      # NDJSON append/read, monotonic seq, EventEmitter subscription
  store.js       # run state + atomic snapshot, rebuild from log
  queue.js       # concurrency limit; gates release their slot
  gates.js       # gate validation and answer application
tests/unit/orchestrator/
  engine.test.js worktree.test.js events.test.js store.test.js queue.test.js gates.test.js
tests/integration/full-loop.test.js
state/                                # gitignored: events.ndjson, runs.json, worktrees/
docs/adr/0004-orchestrator-persistence.md
```

## Code Style

Mirror `server/config/*` and `server/runners/*`: named exports, plain functions over classes except
the single `Factory` facade, 2-space indent, single quotes, semicolons, early returns, explicit
errors. Example of the event append contract:

```js
export function appendEvent(log, { runId, stageId, type, data }) {
  const event = { schemaVersion: 1, seq: log.lastSeq + 1, at: Date.now(), runId, stageId, type, data };
  log.stream.write(`${JSON.stringify(event)}\n`);
  return event;
}
```

## Testing Strategy

- Pure unit tests for engine routing, gate transitions, queue accounting and event sequencing.
- Worktree tests create a temporary git repo with `git init` + one commit, then assert branch name,
  worktree path, removal on completion and no stale entries after cancel.
- Crash-recovery test: append events, delete/truncate the snapshot, rebuild from the log and assert
  identical run state.
- Integration test uses an injected fake runner (no CLI, no API key) to drive
  `triage → spec(gate) → implement → review → handoff → end` and assert the event sequence and
  gate behaviour.
- No secrets in fixtures; no live agent execution in CI.

## Boundaries

- **Always:** resolve `targetRepo` to an absolute path at load; use run-scoped branch names;
  serialise worktree operations; append the event before mutating the snapshot; validate gate
  answers against the run's current gate; update this spec before changing the event schema.
- **Ask first:** new dependencies; changing the event shape or branch naming; enabling auto-merge;
  pointing the factory at a different repository; running against a repo with uncommitted work.
- **Never:** push, merge, delete remote branches or deploy; force-remove a worktree without an
  explicit flag recorded in the event log; run agents with permission bypasses; write secrets or
  webhook payload text verbatim into events; change config for a run already in flight.

## Success Criteria

- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22.
- [ ] `startRun()` creates a worktree on a unique `factory/<runId>/<slug>` branch and removes it on
      completion; `cancel()` removes it after aborting the runner.
- [ ] With a fake runner, a run reaches `handoff` and emits one event per stage transition in order.
- [ ] The `spec` gate blocks until `answerGate()` is called; feedback keeps the run on `spec`;
      approval advances to `implement`.
- [ ] A run waiting at a gate does not count against the concurrency limit.
- [ ] Events are monotonic (`schemaVersion`, `seq`, `at`, `runId`, `stageId`, `type`, `data`) and the
      snapshot can be rebuilt from the log with identical state.
- [ ] No stage can merge, push or deploy; tests assert no such command is constructed.
- [ ] ADR-0004 records the event-log-as-source-of-truth decision and worktree lifecycle.

## Out of Scope (Deferred)

- HTTP REST/SSE, webhook ingest and UI — `factory-server`, `automations`, `factory-ui`.
- GitHub issue/PR creation via `gh` — `factory-server` adapter; V1 handoff reports a PR the builder
  opens with `gh` from its own instructions.
- Scoring, self-improvement and benchmarking — V2 outer loop; the event log is shaped to support them.
- Visual verification execution — `quality-skills` prompts run inside the builder stage.
- Session resumption across stages — V1 passes structured outputs forward.
- Merging, tagging, releasing or deploying.

## Open Questions (proposed answers — confirm on approval)

1. `/home/omer/scratch-repo` does not exist. Tests use temporary git repos; before a live run you
   create/point to a real scratch repo. **Proposed: yes, tests are self-contained.**
2. Gate answers are `{ approved: boolean, feedback?: string }`. **Proposed: yes.**
3. A run is `done` at PR handoff; the human merges outside the factory. **Proposed: yes.**
4. On completion, remove the worktree but keep the local branch until the PR is merged.
   **Proposed: yes.**
5. Event log retention is unlimited in V1. **Proposed: yes** (small local volume).

## Sources

- Git worktree: <https://git-scm.com/docs/git-worktree> — `add -b <branch> <path> <commit-ish>`,
  `remove <worktree>` only for clean trees, and stable `list --porcelain` format.
- Persistence shape: `docs/adr/0002-local-factory-service.md` (ADR-0002).
