# ADR-0006: Ephemeral factory UI state

## Status

Proposed — 2026-11-29

## Date

2026-11-29

## Context

Gr8r Studio renders HTML strings from a store and persists only `{ data, prefs, views, collapsed }`.
The factory has its own authoritative state in the orchestrator's event log, and it runs locally with
a token and absolute paths that must not leak into browser storage. SSE can emit many events per
second during a long stage, while `render()` rebuilds the shell and preserves focus and scroll only
when callers use its focus keys and `data-keep` anchors.

## Decision

- Keep factory state in a separate `S.factory` slice that is never persisted. The existing
  `save()` contract stays unchanged.
- A pure reducer in `src/core/factory-state.js` owns event deduplication by `seq`, a 500-event cap,
  run mutation from event types, gate detection and derived selectors. DOM modules only render it.
- SSE callbacks are deduplicated by event id and batched into at most one `render()` per animation
  frame, so a busy stage cannot reset the caret in an open gate form.
- The API token lives in `sessionStorage` and a `SameSite=Strict` `factory_token` cookie. It never
  appears in a URL, HTML, localStorage or logs. `EventSource` uses the cookie; fetch uses the Bearer
  header.
- On API failure the UI shows a retryable error state. It never fabricates demo runs.
- All markup uses the existing design tokens, `.stat` cards, `ic()` icons and `esc()` escaping;
  status is always paired with text, not colour alone.

## Alternatives Considered

### Persist factory runs to localStorage

- Pros: survives a page reload without the API.
- Cons: duplicates the event log, risks stale gates, and could leak local paths or tokens. Rejected.

### Render on every SSE event

- Pros: simplest code.
- Cons: destroys focus/scroll and wastes work during high-frequency stages. Rejected.

### Token in the SSE query string

- Pros: no server change.
- Cons: token leaks into URLs, browser history and proxy logs. Rejected in favour of a cookie.

## Consequences

- A page refresh refetches runs and blueprint, and SSE backfills from `Last-Event-ID`; no client-side
  replay cache is needed.
- The reducer is unit-testable without a DOM, which covers the riskiest state logic.
- Accessibility and responsive behaviour still need a manual browser pass at 320/768/1024/1440 px;
  no automated browser runner is configured in this repository. The browser relay was not attached
  during implementation, so keyboard-only approval, console cleanliness and the breakpoint pass
  were **not** observed and remain a manual verification step.
