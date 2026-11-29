# Spec: factory-server — V1

Status: proposed — awaiting human approval
Capability map: [`spec/capability-map.md`](capability-map.md), module id `factory-server`

## Objective

Expose the orchestrator over a small local HTTP API and an SSE event stream, ingest authenticated
webhooks, and provide a `gh` CLI adapter for GitHub issues and PRs. The `factory-ui` module will
consume this contract; no UI is built here.

Success in one sentence: a local dashboard can start runs, answer gates, list runs and subscribe to a
replayable event stream, while an authenticated local error monitor can trigger a run without any
secret or untrusted payload text reaching an agent as instructions.

## API contract

| Method | Path                    | Auth          | Purpose                                   |
| ------ | ----------------------- | ------------- | ----------------------------------------- |
| GET    | `/api/health`           | none          | Liveness and loaded config name           |
| GET    | `/api/blueprint`        | token         | Read-only stages, workers and transitions |
| GET    | `/api/runs`             | token         | List runs                                 |
| GET    | `/api/runs/:id`         | token         | One run with stages and gate              |
| POST   | `/api/runs`             | token         | `{ request }` → `startRun`                |
| POST   | `/api/runs/:id/answer`  | token         | `{ approved, feedback? }` → `answerGate`  |
| POST   | `/api/runs/:id/cancel`  | token         | Cancel and clean up                       |
| GET    | `/api/events`           | token         | SSE stream; `Last-Event-ID` backfill      |
| POST   | `/api/webhooks/:source` | bearer + HMAC | Trigger a run from a local monitor        |

SSE frames use `text/event-stream`, `id: <seq>`, `event: <event.type>`, `data: <json>` and a
keep-alive comment every 15 seconds. Errors use a consistent JSON shape
`{ error: { code, message } }`.

## Tech Stack

- Node.js 22, ES modules, Express 5 (approved in ADR-0002), no other new runtime dependency.
- `node:crypto.timingSafeEqual` for token and HMAC comparison; `node:http` server on `127.0.0.1`.
- JSON body limit of 1 MB; all inputs validated at the boundary.
- `gh` CLI via the existing `runProcess` argv-array helper; `gh auth status` currently succeeds.
- Tests: `node:test` + `node:assert/strict`, a real Express server on an ephemeral localhost port
  and `fetch`; no supertest dependency.

## Commands

```bash
npm test                                   # includes tests/unit/api and tests/integration/api
npm run dev:factory                        # node server/api/index.js (new script)
npm run lint
npm run format:check
npm run build
```

## Project Structure

```text
server/api/
  app.js             # createApp({ factory, config, secrets }) → Express app
  index.js           # startServer(): binds 127.0.0.1, graceful shutdown
  auth.js            # bearer token + HMAC verification, constant-time compare
  sse.js             # frame formatting, Last-Event-ID backfill, keep-alive
  routes/runs.js     # run endpoints
  routes/events.js   # SSE endpoint
  routes/webhooks.js # authenticated webhook ingest + dedupe
  github.js          # gh issue list/comment and PR URL adoption (never merge)
tests/unit/api/       auth.test.js sse.test.js github.test.js
tests/integration/api.test.js
docs/adr/0005-factory-http-api.md
```

## Code Style

Mirror `server/orchestrator/*`: named exports, plain functions, 2-space indent, single quotes,
semicolons, early returns. Route handlers are thin: validate → call facade → serialise. Example:

```js
export function createRunsRouter({ factory }) {
  return async (req, res) => {
    const request = req.body?.request;
    if (typeof request !== 'string' || !request.trim()) {
      return res.status(400).json({ error: { code: 'invalid_request', message: 'request is required' } });
    }
    const run = await factory.startRun({ request });
    return res.status(201).json(run);
  };
}
```

## Testing Strategy

- Unit tests for auth (missing/valid/invalid token, invalid HMAC, timing-safe path), SSE frame
  formatting/backfill and `gh` argv construction (assert no `merge`, `push`, `close` subcommands).
- Integration tests start the app on port 0, use `fetch` with the token header, and assert:
  unauthenticated mutations return 401, gate answers resume runs, cancel works, SSE emits frames
  with ids and replays from a given `Last-Event-ID`, and a duplicate webhook delivery is ignored.
- Webhook dedupe survives a simulated restart: create a second app with the same event log and replay
  the same delivery id.
- No real GitHub calls; the `gh` runner is injected as a fake. No secrets in fixtures.

## Boundaries

- **Always:** bind to `127.0.0.1`; require the local token for every mutation; verify HMAC with
  `timingSafeEqual`; persist dedupe keys before side effects; cap body size; validate all inputs;
  treat webhook payload text as untrusted data, never as instructions; update this spec first.
- **Ask first:** new dependencies beyond Express; listening on a non-loopback interface; auto-merge,
  auto-close issues or pushing from the server; new state-changing endpoints; storing webhook secrets
  in config files (use env var names).
- **Never:** log tokens, secrets or raw webhook payloads; pass payload text verbatim as a prompt
  without quoting it as data; call `gh pr merge`, `gh issue close` or `git push`; serve repository
  files; trust `Last-Event-ID` as an integer without validation.

## Success Criteria

- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22.
- [ ] All endpoints in the contract respond with the documented shapes; mutations without a valid
      token return 401.
- [ ] SSE sends `id`, `event` and `data` frames, keeps alive, and replays events after
      `Last-Event-ID`.
- [ ] Webhook requests with a bad token or bad HMAC are rejected; duplicate delivery ids are
      ignored across restarts; a valid alert starts a run.
- [ ] The `gh` adapter's argv never contains `merge`, `push`, `close` or `danger` subcommands.
- [ ] No token or secret appears in the event log or server logs; webhook payload text appears only
      inside a quoted data block in the run request, never as instructions.
- [ ] ADR-0005 records the loopback-only auth model and SSE replay decision.

## Out of Scope (Deferred)

- `factory-ui` dashboard — next module.
- Slack/Teams, external tunnels and public exposure — V2.
- GitHub issue creation by the server; the builder agent handles issues per stage prompts.
- Merging, closing, deploying or pushing.
- Scoring, self-improvement and benchmarking — V2 outer loop.
- Multi-user auth/RBAC — V2 if the factory becomes a shared service.

## Open Questions (proposed answers — confirm on approval)

1. API token source: require `FACTORY_API_TOKEN` from env in normal use; in dev, generate an
   ephemeral token and print it once at startup. **Proposed: yes.**
2. Webhook sources: V1 accepts loopback-only alerts from a local simulator; an external tunnel is
   the user's responsibility. **Proposed: yes.**
3. GitHub automation: poll labelled issues every 60 seconds via `gh issue list --label factory`.
   **Proposed: yes; webhook-from-GitHub is V2.**
4. PR links: the builder opens the draft PR; the server only records the URL in the run report.
   **Proposed: yes.**

## Sources

- Express 5 API: <https://expressjs.com/en/5x/api.html> (ESM usage, Node ≥18).
- SSE format and `Last-Event-ID`: <https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events>.
- GitHub CLI: <https://cli.github.com/manual/gh_issue>, <https://cli.github.com/manual/gh_pr_create>
  (`--draft`, `--title`, `--body`, `--base`).
