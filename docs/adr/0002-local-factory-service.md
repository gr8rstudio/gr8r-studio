# ADR-0002: Local-first factory service on Express 5

## Status

Proposed — stack direction selected by user 2026-11-28; not yet implemented

## Date

2026-11-28

## Context

We are adding a software-factory control plane to Gr8r Studio. The user chose to reuse the existing
UI design, run a real inner loop with local CLI agents in git worktrees, and allow a Node backend
plus the dependencies needed for config parsing and visual verification.

Constraints from the user and the approved capability map:

- No framework migration of the frontend; `factory-ui` extends the existing Vite/ESM app with new
  pages, views and actions.
- V1 inner loop: triggers → triage → spec (human approval) → implement → review → PR handoff. No
  auto-merge and no explicit deploy.
- One long-lived local process, CLI agents in worktrees, concurrency-limited queue. No reliance on
  serverless request timeouts.
- Config as code: YAML blueprint plus markdown workers/stages/skills/automations, validated and
  reloaded for new runs only.
- Existing CI (`lint`, `format:check`, `vite build`) must stay green; Node is pinned to 22 by
  `.nvmrc` and the CI workflow.

## Decision

1. Keep the Vite + plain-ESM frontend. Add factory pages to it; do not adopt Next.js or React.
2. Add one long-lived Node 22 ESM service using **Express 5**, exposing REST plus SSE and bound to
   `127.0.0.1`. Module boundaries inside the process are `server/config`, `server/runners`,
   `server/orchestrator` and `server/api`, each independently unit-tested.
3. The append-only NDJSON event log is the source of truth. Every event carries `schemaVersion`,
   `seq` (monotonic), `runId` and `stageId`. The JSON snapshot is a derived cache with a `lastSeq`
   marker, written atomically via temp-file + rename. The orchestrator is the single writer.
4. `targetRepo` in `factory.yaml` is relative to the config root; the loader resolves it to an
   absolute path in memory. Branch names include the run id, and worktree creation is serialised.
5. Vite's dev server proxies `/api` and `/events` to the service port. No CORS configuration is
   needed in development; production serves the static build and the API from one origin.
6. Webhooks are loopback-only in V1, fed by a local error-monitor simulator. A source outside the
   machine requires a user-managed tunnel, which is out of V1 scope. Webhook auth uses bearer
   token plus HMAC, with dedupe keyed by `(source, deliveryId)` and persisted in the event store.
7. State-changing REST and SSE endpoints require a local token in V1. "No deploy" means the factory
   performs no deploy action; preview deployments created by a host are outside factory control.
8. Human gates are enforced in the orchestrator: a run waits at spec approval without holding a
   concurrency slot, and the handoff stage never merges a PR.
9. Child processes are killed as a process group on cancellation or shutdown; SIGTERM/SIGINT drain
   in-flight work; stdout is bounded; worktrees are cleaned up on exit with run-scoped branches.
10. ESLint's flat config is extended with Node globals for `server/**/*.js` before any server code
    lands. Playwright belongs to the builder's quality skills, not the service runtime; it stays a
    dev dependency and is not on the Vercel build path.

## Alternatives Considered

### Raw `node:http`

- Pros: no framework dependency; full control.
- Cons: we would hand-roll routing, JSON parsing, bearer middleware, error handling and SSE
  helpers for ~10 endpoints. Rejected in favour of a thin, documented router layer.
  Source: <https://nodejs.org/api/http.html>

### Next.js route handlers, or a full Next.js rewrite

- Pros: unified dev/deploy story; documented Web `Request`/`Response` streaming.
- Cons: route handlers are request-scoped while our work is a long-lived process; `maxDuration`
  is platform-set; self-hosting streaming needs proxy configuration and a drain window. A rewrite
  would also replace the entire existing UI and CSS system for no V1 functional gain.
  Sources: <https://nextjs.org/docs/app/api-reference/file-conventions/route>,
  <https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config>,
  <https://nextjs.org/docs/app/guides/self-hosting>

### NestJS

- Pros: modules/DI, guards, first-party auth, queues, webhooks and MCP packages; good fit if the
  factory later becomes a shared multi-user service.
- Cons: architecture and boilerplate disproportionate to one local process with ~10 endpoints.
  Rejected for V1, not permanently.
  Source: <https://docs.nestjs.com/introduction>

## Consequences

- Positive: the existing UI, design tokens and CI stay intact; the service has a documented,
  minimal HTTP layer; replays have a stable event schema to read from.
- Negative: one process is a single point of failure; loopback binding limits external triggers;
  several requirements above are promises to enforce in later module specs, not yet implemented.
- Follow-ups: `SPEC-factory-config.md` owns config shape and path resolution; `agent-runner` owns
  structured output and usage normalisation; `orchestrator` owns gates, queue, process lifecycle
  and persistence; `factory-server` owns API auth, SSE replay and webhook dedupe; `factory-ui` owns
  store integration and the Vite proxy; `quality-skills` owns Playwright.
- Replay/benchmarking in V2 should run as a separate scheduled worker so it cannot starve the inner
  loop.
