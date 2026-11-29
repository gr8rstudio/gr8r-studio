# ADR-0005: Loopback-only factory HTTP API

## Status

Proposed — 2026-11-29

## Date

2026-11-29

## Context

The factory UI needs to start runs, answer spec gates, list runs and follow live stage progress. The
factory itself runs locally with CLI agents and a file-backed event log. We need a small API that
does not become a public service or a second source of truth for run state.

Constraints: Node 22, Express 5 already approved in ADR-0002, loopback-only binding, no secrets in
logs, and eventual replays for scoring.

## Decision

- Serve REST and SSE from one Express 5 app bound to `127.0.0.1`. No CORS is needed because the Vite
  dev server proxies `/api` to this service; production serves from the same origin later.
- Require a bearer token for every mutation and for SSE. In normal use the token comes from
  `FACTORY_API_TOKEN`; in development a random token is generated and printed once at startup.
- Webhooks use a separate bearer token plus HMAC-SHA256 with `timingSafeEqual`. Delivery ids are
  recorded as `webhook.received` events before any side effect, so dedupe survives restarts.
  Payloads are quoted as data in the run request, never treated as instructions.
- SSE frames carry `id: <seq>` from the event log; `Last-Event-ID` triggers backfill from the log.
  A keep-alive comment is sent every 15 seconds. The orchestrator and API share one event-log
  instance so sequence numbers cannot collide.
- The `gh` adapter is limited to `issue list`, `issue comment` and local PR URL adoption. It never
  merges, closes, pushes or creates PRs. PRs remain a human merge decision.
- Body size is capped at 1 MB; errors use `{ error: { code, message } }`.

## Alternatives Considered

### Public HTTP service with OAuth

- Pros: usable from anywhere.
- Cons: needs a real identity provider, rate limiting and a deployment model. Deferred to V2.

### WebSocket instead of SSE

- Pros: bidirectional.
- Cons: factory commands already have dedicated POST routes; SSE gives replay-by-id for free and
  is simpler to proxy. Rejected for V1.

### Passing webhook payloads directly as prompts

- Pros: less code.
- Cons: untrusted text could contain instructions and trigger unintended agent actions. Rejected.

## Consequences

- The API is local and single-user; a separate process on the same machine can still reach it if it
  has the token. That is acceptable for V1.
- SSE replay depends on stable event `seq` values, so the event log must be the only writer.
- External alerts require a user-managed tunnel; GitHub webhooks are V2 (V1 polls labelled issues).
- Preview deployments triggered by a host on agent PR branches are outside the factory's control;
  the factory itself never deploys.
