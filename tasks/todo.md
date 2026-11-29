# Task list — factory-server (V1)

Plan: `tasks/plan.md` · Spec: `spec/SPEC-factory-server.md`

---

## Task 1: Add token and HMAC authentication

**Description:** Constant-time comparison helpers for the local API token and webhook HMAC
signatures, plus Express middleware.

**Acceptance criteria:**

- [x] Missing, malformed or invalid tokens return 401 without side effects.
- [x] HMAC verification uses `timingSafeEqual` and rejects bad signatures.
- [x] No secret value appears in errors or logs.

**Verification:**

- [x] Tests pass: `node --test tests/unit/api/auth.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: assert an invalid token never reaches a route handler

**Dependencies:** None

**Files likely touched:**

- `server/api/auth.js`
- `tests/unit/api/auth.test.js`

**Estimated scope:** Small (2 files)

---

## Task 2: Format and backfill SSE frames

**Description:** Build SSE frames from event-log records with ids and named event types, plus
backfill by `Last-Event-ID`.

**Acceptance criteria:**

- [x] Frames include `id: <seq>`, `event: <type>` and `data: <json>`.
- [x] An invalid `Last-Event-ID` is rejected; a valid one returns only later events.
- [x] Keep-alive comments are generated on a fixed interval.

**Verification:**

- [x] Tests pass: `node --test tests/unit/api/sse.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: inspect a sample frame against MDN's format

**Dependencies:** None

**Files likely touched:**

- `server/api/sse.js`
- `tests/unit/api/sse.test.js`

**Estimated scope:** Small (2 files)

---

## Task 3: Build the Express app and runs API

**Description:** Create the Express 5 app, mount health, blueprint and run routes with token auth,
and add the `express` dependency.

**Acceptance criteria:**

- [x] `GET /api/health` and `GET /api/blueprint` respond; blueprint requires a token.
- [x] `POST /api/runs`, `POST /api/runs/:id/answer` and `POST /api/runs/:id/cancel` work with a token.
- [x] Errors use `{ error: { code, message } }`; bodies are capped at 1 MB.

**Verification:**

- [x] Tests pass: `node --test tests/integration/runs-api.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: curl the endpoints with and without the token

**Dependencies:** Task 1

**Files likely touched:**

- `server/api/app.js`
- `server/api/routes/runs.js`
- `tests/integration/runs-api.test.js`
- `package.json` / `package-lock.json`

**Estimated scope:** Medium (4 files)

---

## Checkpoint: Foundations

- [x] Unauthenticated mutations return 401
- [x] Runs can be started, answered and cancelled over HTTP

---

## Task 4: Expose the SSE endpoint

**Description:** Mount `GET /api/events` with token auth, event replay and periodic keep-alive.

**Acceptance criteria:**

- [x] The response is `text/event-stream` with `id`, `event` and `data` fields.
- [x] `Last-Event-ID` replays only later events.
- [x] Closing the client removes the subscriber without errors.

**Verification:**

- [x] Tests pass: `node --test tests/integration/events-api.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: connect, emit an event, observe the frame

**Dependencies:** Tasks 2, 3

**Files likely touched:**

- `server/api/routes/events.js`
- `server/api/app.js`
- `tests/integration/events-api.test.js`

**Estimated scope:** Small (3 files)

---

## Task 5: Ingest authenticated webhooks with dedupe

**Description:** Mount `POST /api/webhooks/:source` with bearer + HMAC verification and dedupe keys
persisted before side effects.

**Acceptance criteria:**

- [x] Bad token or bad HMAC is rejected before a run starts.
- [x] A duplicate delivery id is ignored, including after an app restart.
- [x] Payload text is passed to the run as quoted data, never as instructions.

**Verification:**

- [x] Tests pass: `node --test tests/integration/webhooks-api.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: replay the same delivery id twice and assert one run

**Dependencies:** Task 3

**Files likely touched:**

- `server/api/routes/webhooks.js`
- `server/api/app.js`
- `tests/integration/webhooks-api.test.js`

**Estimated scope:** Small (3 files)

---

## Task 6: Add the GitHub CLI adapter

**Description:** Wrap `gh issue list/comment` and PR URL adoption via argv arrays; never merge,
close or push.

**Acceptance criteria:**

- [x] Argv never contains `merge`, `push`, `close` or `danger` subcommands.
- [x] Issue listing parses `--json` output; comments write the body to a temp file and pass it with
      `--body-file <path>`.
- [x] The runner is injectable for hermetic tests.

**Verification:**

- [x] Tests pass: `node --test tests/unit/api/github.test.js` (RED first)
- [x] Build succeeds: `npm run build`
- [x] Manual: `gh issue list --label factory --state open` works with current auth

**Dependencies:** None (can run in parallel with Tasks 1 and 2)

**Files likely touched:**

- `server/api/github.js`
- `tests/unit/api/github.test.js`

**Estimated scope:** Small (2 files)

---

## Checkpoint: Streams and triggers

- [x] SSE replays from Last-Event-ID
- [x] Duplicate webhook deliveries are ignored across restarts

---

## Task 7: Add the server entrypoint, ADR and full integration test

**Description:** Add `npm run dev:factory`, a loopback-only entrypoint with graceful shutdown,
ADR-0005 and a full API integration test.

**Acceptance criteria:**

- [x] `npm run dev:factory` binds only `127.0.0.1` and exits cleanly on SIGTERM.
- [x] ADR-0005 records the auth model and SSE replay decision.
- [x] Full integration test covers start → gate answer → SSE event → webhook trigger.

**Verification:**

- [x] `npm test` green
- [x] `npm run lint && npm run format:check && npm run build` green
- [x] Manual: `npm run dev:factory` prints one dev token and serves `/api/health`

**Dependencies:** Tasks 4, 5, 6

**Files likely touched:**

- `server/api/index.js`
- `docs/adr/0005-factory-http-api.md`
- `package.json`
- `tests/integration/server.test.js`

**Estimated scope:** Medium (4 files)

---

## Checkpoint: Complete

- [x] All success criteria in `spec/SPEC-factory-server.md` are met
- [x] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22
- [ ] Human review before the next module (`factory-ui`) starts
