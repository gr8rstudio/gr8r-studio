# Task list — factory-ui (V1)

Plan: `tasks/plan.md` · Spec: `spec/SPEC-factory-ui.md`

---

## Task 1: Add the factory state reducer and UI test glob

**Description:** Pure helpers for factory state: event dedupe by seq, 500-event cap, gate detection,
status filters, cycle-time calculation and error-state mapping. Include UI tests in `npm test`.

**Acceptance criteria:**

- [x] `applyFactoryEvent(state, event)` ignores duplicates and out-of-order seq values.
- [x] Events are capped at 500 while `lastSeq` keeps increasing.
- [x] Gate detection, status filtering and cycle time are pure and testable without DOM.

**Verification:**

- [x] Tests pass: `node --test tests/unit/ui/factory-state.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: inspect the reducer output for a sample gated run

**Dependencies:** None

**Files likely touched:**

- `src/core/factory-state.js`
- `tests/unit/ui/factory-state.test.js`
- `package.json`

**Estimated scope:** Small (3 files)

---

## Task 2: Add REST and SSE clients

**Description:** `fetch` wrapper with token header and standard error mapping, plus an `EventSource`
client that deduplicates by seq and batches notifications with `requestAnimationFrame`.

**Acceptance criteria:**

- [x] API errors map to `{ code, message }` and never include the token.
- [x] SSE frames are parsed safely; `Last-Event-ID` is sent on reconnect by the browser.
- [x] Callbacks are batched to at most one per animation frame.

**Verification:**

- [x] Tests pass: `node --test tests/unit/ui/clients.test.js` (RED first, injected fetch/EventSource)
- [x] Build succeeds: `npm run build`
- [x] Manual: verify no token appears in URLs or DOM

**Dependencies:** None

**Files likely touched:**

- `src/core/api.js`
- `src/core/eventsource.js`
- `tests/unit/ui/clients.test.js`

**Estimated scope:** Small (3 files)

---

## Task 3: Wire the dev proxy and cookie auth fallback

**Description:** Add `/api` proxy in Vite and accept the `factory_token` cookie in the server's auth
middleware for SSE requests.

**Acceptance criteria:**

- [x] Vite proxies the `/api` prefix (including `/api/events`) to `127.0.0.1:4317`.
- [x] `auth.requireToken` accepts the cookie in addition to the Bearer header, constant-time.
- [x] Missing/invalid cookie still returns 401.

**Verification:**

- [x] Tests pass: `node --test tests/unit/api/auth-cookie.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: `npm run dev` + `npm run dev:factory` reach the API from the browser

**Dependencies:** None

**Files likely touched:**

- `vite.config.js`
- `server/api/auth.js`
- `tests/unit/api/auth-cookie.test.js`

**Estimated scope:** Small (3 files)

---

## Checkpoint: Foundations

- [x] Reducer deduplicates by seq and caps events at 500
- [x] API client surfaces errors; SSE client reconnects with Last-Event-ID

---

## Task 4: Build dashboard, runs list and blueprint pages

**Description:** Three page modules and token-only CSS: dashboard with gate queue and KPI cards,
filterable runs list, read-only blueprint viewer.

**Acceptance criteria:**

- [x] Each page has loading, empty, error and success states.
- [x] KPI cards reuse `.stat`; lists reuse existing row patterns and `--gutter`.
- [x] Markup is escaped; status is paired with text and icons.

**Verification:**

- [x] `npm run lint` and `npm run format:check` pass
- [x] Build succeeds: `npm run build`
- [x] Manual: render each page against the real API with no console errors

**Dependencies:** Tasks 1, 2, 3

**Files likely touched:**

- `src/pages/factory.js`
- `src/pages/factory-runs.js`
- `src/pages/factory-blueprint.js`
- `src/styles/pages/factory.css`

**Estimated scope:** Medium (4 files)

---

## Task 5: Build the run drawer with the gate form

**Description:** Reuse the existing drawer overlay to show stage timeline, outputs, event log, gate
approval form, cancel and PR link.

**Acceptance criteria:**

- [x] Gate form validates approved/feedback before submit and keeps state on failure.
- [x] Cancel and gate actions use `data-a` handlers; focus returns to the opener.
- [x] Live stage updates do not reset the feedback textarea.

**Verification:**

- [x] `npm run lint` and `npm run format:check` pass
- [x] Build succeeds: `npm run build`
- [x] Manual: approve a gate with keyboard only

**Dependencies:** Task 4

**Files likely touched:**

- `src/overlays/factory-drawer.js`
- `src/styles/pages/factory.css`

**Estimated scope:** Small (2 files)

---

## Task 6: Wire actions, routes and the Factory sidebar group

**Description:** Register `A.factory*` handlers, new routes/icons/page map, the sidebar group with a
gate-count badge, and import the actions module in `main.js`.

**Acceptance criteria:**

- [x] Dashboard, runs and blueprint routes resolve with correct titles and breadcrumbs.
- [x] Sidebar shows the Factory group with the current gate count.
- [x] New run, answer, cancel, refresh and connect actions work with keyboard.

**Verification:**

- [x] `npm run lint` and `npm run format:check` pass
- [x] Build succeeds: `npm run build`
- [x] Manual: tab through the factory surfaces and open/close the drawer

**Dependencies:** Tasks 4, 5

**Files likely touched:**

- `src/actions/factory.js`
- `src/shell/layout.js`
- `src/shell/render.js`
- `src/main.js`

**Estimated scope:** Medium (4 files)

---

## Checkpoint: Surfaces

- [x] All three routes render with real API data
- [x] Gate answer and cancel work by keyboard

---

## Task 7: Record the state ADR and complete final verification

**Description:** Write ADR-0006, run the full test/lint/format/build gate, and perform or explicitly
record the browser checks at four breakpoints.

**Acceptance criteria:**

- [x] ADR-0006 records why factory state is ephemeral and SSE is batched.
- [x] Full suite green; no generated factory state appears in `git status`.
- [x] Browser checks at 320/768/1024/1440 px are completed or explicitly reported as not run.

**Verification:**

- [x] `npm test` green
- [x] `npm run lint && npm run format:check && npm run build` green
- [x] Manual: keyboard pass and console check in the available browser tooling

**Dependencies:** Task 6

**Files likely touched:**

- `docs/adr/0006-factory-ui-state.md`

**Estimated scope:** Small (1 file)

---

## Checkpoint: Complete

- [x] All success criteria in `spec/SPEC-factory-ui.md` are met
- [x] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the outer loop (V2)
