# ADR-0004: Event log as the run source of truth

## Status

Proposed — 2026-11-29

## Date

2026-11-29

## Context

Factory runs are long-lived, interrupted by human gates, and will later be replayed for scoring and
benchmarking. We need to know exactly what happened in a run, including which config produced each
stage, even if the process crashes between writes. A single mutable run record cannot answer that
questions after a crash or a mid-run edit to the blueprint.

Constraints: local single-process service, Node 22, no database server, append-only history, and
live SSE consumers that need event ids for reconnects.

## Decision

- The append-only NDJSON event log is the source of truth. Every event carries `schemaVersion`,
  a monotonic `seq`, `at`, `runId`, `stageId`, `type` and `data`.
- Run state is derived by replaying events. A JSON snapshot is a cache with a `lastSeq` marker and
  is written atomically via temp file + rename. If the snapshot is missing, stale or unreadable, it
  is rebuilt from the log.
- The orchestrator is the single writer. Subscribers receive events synchronously for later SSE;
  `Last-Event-ID` replay will use `seq`.
- Each run owns one git worktree on branch `factory/<runId>/<slug>`. Worktree operations are
  serialised; the worktree is removed on completion or cancellation, while the local branch is kept
  until the PR is merged. Never force-remove without a recorded flag.
- Gates release their concurrency slot while waiting for a human answer.
- No orchestrator command merges, pushes, deploys or deletes remote refs.

## Alternatives Considered

### Mutable JSON state only

- Pros: simplest to write.
- Cons: a crash mid-write loses history and makes replay impossible. Rejected.

### SQLite via `node:sqlite`

- Pros: transactions and indexing.
- Cons: adds a storage engine and schema migrations to a local single-user tool; later versions may
  still need an append-only audit trail. Deferred.

### One worktree reused across all runs

- Pros: less disk usage.
- Cons: concurrent runs would corrupt each other's changes and make provenance ambiguous. Rejected.

## Consequences

- Replaying a run is deterministic as long as event shapes stay stable; schema changes require a new
  `schemaVersion` and a migration in the reducer.
- The snapshot can be deleted at any time without losing run state.
- Event volume is unbounded in V1; pruning needs a retention policy before long-term use.
- Worktree paths live under `<targetRepo>/.factory/worktrees/`; this directory must be gitignored in
  the target repository. Serialisation is in-process, so two factory processes targeting the same
  repository can still race; that is out of V1 scope.
- `git worktree remove` only removes clean trees unless forced; a dirty tree is kept and reported as
  `failed` rather than silently destroyed.

## Sources

- <https://git-scm.com/docs/git-worktree> — `add -b`, `remove`, `list --porcelain`.
- `docs/adr/0002-local-factory-service.md` — event schema and service boundaries.
