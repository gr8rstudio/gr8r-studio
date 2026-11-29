# Implementation Plan: factory-ui (V1)

Source spec: `spec/SPEC-factory-ui.md`
Previous module plan: `tasks/plan-factory-server.md` (complete, archived)

## Overview

Add the factory control plane to the existing Gr8r Studio shell: ephemeral state reducer, REST/SSE
clients, three pages, a run drawer with human gates, actions/routing/sidebar wiring, and a design
ADR. No framework migration and no persistence of factory state.

## Architecture Decisions

- `S.factory` is ephemeral; `save()` continues to persist only `{data, prefs, views, collapsed}`.
- A pure reducer owns event dedupe by `seq`, the 500-event cap and gate detection; DOM code only
  renders it.
- SSE events are batched into at most one `render()` per animation frame.
- The token lives in `sessionStorage` plus a `SameSite=Strict` cookie; never in URLs/localStorage.
- Vite dev proxies `/api` to `127.0.0.1:4317`; auth accepts the cookie for SSE.
- All markup uses existing tokens, `ic()` icons, `esc()` escaping and the `data-a` action table.

## Dependency Graph

```text
Task 1: state reducer ─┐
Task 2: API/SSE clients ┼── Task 4: pages + CSS
Task 3: proxy + cookie ─┘        │
                         Task 5: run drawer
                                  │
                         Task 6: actions + routing + sidebar
                                  │
                         Task 7: ADR + final verification
```

Tasks 1–3 are independent. Tasks 4 → 5 → 6 → 7 are sequential because they share `factory.css`
and the route/sidebar wiring.

## Task List

### Phase 1: Foundations

- [ ] Task 1: Add the factory state reducer and UI test glob
- [ ] Task 2: Add REST and SSE clients
- [ ] Task 3: Wire the dev proxy and cookie auth fallback

### Checkpoint: Foundations

- [ ] Reducer deduplicates by seq and caps events at 500
- [ ] API client surfaces errors; SSE client reconnects with Last-Event-ID

### Phase 2: Surfaces

- [ ] Task 4: Build dashboard, runs list and blueprint pages
- [ ] Task 5: Build the run drawer with the gate form
- [ ] Task 6: Wire actions, routes and the Factory sidebar group

### Checkpoint: Surfaces

- [ ] All three routes render with real API data
- [ ] Gate answer and cancel work by keyboard

### Phase 3: Closure

- [ ] Task 7: Record the state ADR and complete final verification

### Checkpoint: Complete

- [ ] All success criteria in `spec/SPEC-factory-ui.md` are met
- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the outer loop (V2)

## Risks and Mitigations

| Risk                                   | Impact                      | Mitigation                                                       |
| -------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| SSE re-render storm resets focus/caret | High — unusable forms       | Batch with rAF; reuse existing focus/scroll preservation         |
| Token leakage through URL/localStorage | High — credential exposure  | sessionStorage + SameSite cookie; tests assert absence           |
| New UI ignores design tokens           | Medium — inconsistent look  | CSS uses only existing tokens; design review in Task 7           |
| Browser verification not automated     | Medium — visual regressions | Run available browser tooling; state explicitly what was not run |
| Route registration missed              | Medium — 404 on new pages   | Add route names, page map and sidebar entries together in Task 6 |

## Open Questions

- Cookie fallback in auth for SSE.
- Factory sidebar group with gate-count badge.
- Existing drawer overlay reused for run detail.
- Offline shows retryable error, never fake data.

## Parallelization Opportunities

Safe in parallel: Tasks 1, 2 and 3. Then Tasks 4 → 5 → 6 → 7 sequentially.
