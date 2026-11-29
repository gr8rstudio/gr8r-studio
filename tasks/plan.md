# Implementation Plan: factory-server (V1)

Source spec: `spec/SPEC-factory-server.md`
Previous module plan: `tasks/plan-orchestrator.md` (complete, archived)

## Overview

Add a small Express 5 service bound to `127.0.0.1` that exposes the orchestrator over REST and SSE,
ingests authenticated webhooks with persisted dedupe, and wraps the `gh` CLI for issue/PR work. The
UI consumes this contract in the next module.

## Architecture Decisions

- Express 5 only; no supertest, no new runtime dependency beyond Express (approved in ADR-0002).
- Token auth for mutations and SSE; bearer + HMAC for webhooks; all comparisons constant-time.
- SSE frames use the event log's `seq` as `id` and replay from `Last-Event-ID`.
- Webhook dedupe keys are persisted in the event log before any side effect, so they survive
  restarts.
- Route handlers are thin: validate → call facade → serialise. `gh` calls use argv arrays.

## Dependency Graph

```text
Task 1: auth ─────────────┐
Task 2: SSE formatting ───┼── Task 3: app + runs routes
Task 6: gh adapter ───────┘            │
                              Task 4: SSE route
                                        │
                              Task 5: webhooks route
                                        │
                              Task 7: entrypoint + ADR + integration
```

Tasks 1, 2 and 6 are independent. Tasks 3 → 4 → 5 → 7 are sequential.

## Task List

### Phase 1: Foundations

- [ ] Task 1: Add token and HMAC authentication
- [ ] Task 2: Format and backfill SSE frames
- [ ] Task 3: Build the Express app and runs API

### Checkpoint: Foundations

- [ ] Unauthenticated mutations return 401
- [ ] Runs can be started, answered and cancelled over HTTP

### Phase 2: Streams and triggers

- [ ] Task 4: Expose the SSE endpoint
- [ ] Task 5: Ingest authenticated webhooks with dedupe
- [ ] Task 6: Add the GitHub CLI adapter

### Checkpoint: Streams and triggers

- [ ] SSE replays from Last-Event-ID
- [ ] Duplicate webhook deliveries are ignored across restarts

### Phase 3: Closure

- [ ] Task 7: Add the server entrypoint, ADR and full integration test

### Checkpoint: Complete

- [ ] All success criteria in `spec/SPEC-factory-server.md` are met
- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the next module (`factory-ui`) starts

## Risks and Mitigations

| Risk                            | Impact                           | Mitigation                                                |
| ------------------------------- | -------------------------------- | --------------------------------------------------------- |
| Secret leakage into logs/events | High — credential exposure       | Env-backed token, no payload logging, redacted errors     |
| Replayed/hijacked webhooks      | High — duplicate or forged runs  | HMAC + delivered-id dedupe persisted before side effects  |
| SSE reconnect gaps              | Medium — UI misses stage events  | `id: seq` and backfill from `Last-Event-ID`               |
| Accidental `gh` side effects    | High — unwanted merge/close/push | argv allowlist; tests assert forbidden subcommands absent |
| Express 5 ESM/route differences | Medium — broken handlers         | Verify against official API docs; integration tests       |

## Open Questions

- `FACTORY_API_TOKEN` env token; ephemeral dev token printed once.
- Loopback-only webhook simulator; external tunnel out of scope.
- 60-second `gh issue list --label factory` polling; builder owns PR creation.

## Parallelization Opportunities

Safe in parallel: Tasks 1, 2 and 6. Then Tasks 3 → 4 → 5 → 7 sequentially.
