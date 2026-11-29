# Spec: factory-ui — V1

Status: proposed — awaiting human approval
Capability map: [`spec/capability-map.md`](capability-map.md), module id `factory-ui`

## Objective

Add a factory control plane to Gr8r Studio using its existing design system: a dashboard, a runs
list, a run drawer with stage timeline and human gates, a read-only blueprint viewer, and a live SSE
client. No framework migration, no new CSS library. The UI consumes the `factory-server` REST/SSE
contract and never owns orchestration state on disk.

Success in one sentence: a factory engineer can start a run, watch it move through stages, answer a
spec gate and open the resulting PR without leaving the Gr8r Studio shell.

## Design contract

- **Screen job:** answer "what is the factory doing, and what needs me?" Primary action: create a
  run. Secondary action: answer a gate.
- **Hierarchy:** page title → gate queue → run status strip → stage timeline → event log. One h1 per
  page; never skip heading levels.
- **Density:** reuse `--row-h`, `--card-pad`, `--gutter` and the 4pt spacing scale. Rows are compact;
  the gate card is the only deliberately prominent surface.
- **Icons:** `ic('lucide-name')` only; status is always paired with text, never colour alone.
- **States:** loading skeletons, empty ("no runs yet"), error ("factory unreachable" + retry), and
  success ("PR handed off") are required on every data surface.
- **Reject:** purple/indigo gradients, oversized cards, generic hero blocks, equal-padding grids,
  placeholder lorem copy, and per-event full-page spinners.

## Tech Stack

- Existing Vite 6 + plain ES modules + hand-written CSS. No React, Tailwind or component library.
- `EventSource` for SSE (MDN), `fetch` for REST; Vite dev proxy routes `/api` to the localhost
  factory server, so the browser sees one origin.
- State lives in `S.factory` (ephemeral). `src/core/store.js` persists only `{ data, prefs, views,
collapsed }`, so factory data is deliberately not written to localStorage. The API token lives in
  `sessionStorage` and a `SameSite=Strict` cookie for SSE — never in localStorage, the DOM or a URL.
- Tests: `node:test` for pure state helpers; browser verification with the available browser tooling
  at 320/768/1024/1440 px, keyboard-only pass and console check.

## UI surfaces

| Route               | Purpose          | Key content                                                        |
| ------------------- | ---------------- | ------------------------------------------------------------------ |
| `factory`           | Dashboard        | Gate queue, active runs, done today, avg cycle time, recent events |
| `factory-runs`      | Runs list        | Filter by status/stage; row opens the run drawer                   |
| `factory-blueprint` | Blueprint viewer | Read-only stage list with workers and transition rules             |

Run drawer reuses the existing drawer overlay (`S.ui.drawer`) and shows stage timeline, structured
outputs, event log, gate form (approve/reject + feedback), cancel, and PR link. A "New run" modal
posts `{ request }` to `/api/runs`. The sidebar gains a **Factory** group with a gate-count badge.

## Data flow

```text
fetch /api/health|blueprint|runs  →  S.factory.{status,blueprint,runs}
EventSource /api/events           →  S.factory.events (capped at 500)
                                      ↓ batched via requestAnimationFrame
                                  render()
```

- SSE events carry `id: seq`; on reconnect the browser sends `Last-Event-ID` automatically and the
  server backfills. The client deduplicates by `seq`.
- `applyFactoryEvent(state, event)` is a pure reducer in `src/core/factory-state.js`, unit-tested
  without DOM.
- High-frequency events are batched: at most one `render()` per animation frame. `render()` already
  preserves focus, caret and scroll via `data-keep` and focus keys; factory pages must not bypass it.
- Gate answers call `POST /api/runs/:id/answer`; cancel calls `POST /api/runs/:id/cancel`; failures
  show a toast and keep the form state.

## Commands

```bash
npm test                                   # includes tests/unit/ui/factory-state.test.js
npm run dev                                # UI on :5173, proxies /api to :4317
npm run dev:factory                        # factory API on 127.0.0.1:4317
npm run lint
npm run format:check
npm run build
```

## Project Structure

```text
src/core/factory-state.js        # pure reducer + selectors; no DOM imports
src/core/api.js                  # fetch wrapper, token header, error shape
src/core/eventsource.js          # SSE client with seq dedupe + batching
src/pages/factory.js             # dashboard
src/pages/factory-runs.js        # runs list
src/pages/factory-blueprint.js   # read-only blueprint
src/overlays/factory-drawer.js   # stage timeline + gate form
src/actions/factory.js           # data-a handlers for factory pages
src/styles/pages/factory.css     # token-only styles
tests/unit/ui/factory-state.test.js
docs/adr/0006-factory-ui-state.md
```

## Code Style

Follow the existing house style: pages are functions returning HTML strings from `S`; interactions
declare `data-a="factoryAction"` and register handlers on `A`; every edge uses `var(--gutter)`;
semantic tokens for colour, `var(--fs-*)` for type, `ic()` for icons. Example:

```js
export function pageFactoryRuns() {
  const runs = S.factory.runs;
  return `<div class="page">
    <div class="ph"><h1>Factory runs</h1><p>Runs moving through the blueprint.</p></div>
    ${runs.length ? runs.map(runRow).join('') : empty('list-checks', 'No runs yet', 'Start a run from the dashboard.')}
  </div>`;
}
```

## Testing Strategy

- Unit tests (pure, no DOM): `applyFactoryEvent` dedupe by `seq`, cap 500 events, gate detection,
  status filter, cycle-time calculation from `stage.started`/`stage.finished` pairs, and error state
  mapping.
- Browser check with the available browser tooling: load each page with the real API running,
  verify no console errors, tab through controls, activate a gate with the keyboard, check the four
  breakpoints, and verify loading/empty/error states by stubbing responses.
- If no automated browser runner is configured, state that explicitly rather than claiming the
  visual checks ran.

## Boundaries

- **Always:** use existing tokens and components; keep factory state ephemeral; batch SSE renders;
  pair status with text; provide loading/empty/error states; validate event `seq` as a positive
  integer; update this spec before changing the state shape.
- **Ask first:** new runtime dependencies; new CSS framework; persisting factory data or tokens to
  localStorage; new routes that mutate factory state; cookies beyond `factory_token`.
- **Never:** put the token in a URL, localStorage, HTML or logs; render raw event data as HTML
  (escape with `esc()`); call orchestration code in the browser; auto-merge or deploy; re-render the
  whole shell on every SSE frame.

## Success Criteria

- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22.
- [ ] All three routes render with real API data and no console errors.
- [ ] Gate approval/rejection and cancel work with keyboard only; focus returns to the opener.
- [ ] SSE frames are deduplicated by `seq`, backfilled after reconnect, and batched into at most one
      render per animation frame.
- [ ] Token is absent from localStorage, URLs and HTML; the cookie is `SameSite=Strict`.
- [ ] Loading, empty, error and success states exist on each data surface; responsive at 320/768/
      1024/1440 px.
- [ ] ADR-0006 records why factory state is ephemeral and why SSE is batched.

## Out of Scope (Deferred)

- Outer-loop scoring, self-improvement and benchmarking UI — V2.
- Multi-user auth, team permissions and shared dashboards — V2.
- Editing the blueprint from the UI — read-only viewer in V1.
- Charts library; KPI cards use the existing `.stat` component.
- Changing the existing app's project/task data model.

## Open Questions (proposed answers — confirm on approval)

1. SSE token transport: `factory_token` cookie (plus Bearer header for fetch) rather than a query
   parameter. **Proposed: yes; requires a small cookie fallback in `server/api/auth.js`.**
2. Sidebar placement: a **Factory** group with dashboard/runs/blueprint and a gate-count badge.
   **Proposed: yes.**
3. Run detail: reuse the existing drawer overlay. **Proposed: yes.**
4. Offline behaviour: show a retryable error, never fake/simulated runs. **Proposed: yes.**
5. KPI definitions: cycle time from `stage.started`/`stage.finished` event pairs. **Proposed: yes.**

## Sources

- Vite dev proxy: <https://vite.dev/config/server-options#server-proxy> (repo pins Vite 6;
  `server.proxy` is used to reach `127.0.0.1:4317`).
- SSE `EventSource`, `Last-Event-ID` and frame format:
  <https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events>.
