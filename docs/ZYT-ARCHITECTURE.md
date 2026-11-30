# ZYT Autopilot architecture

This document is the implementation contract for ZYT Autopilot. The target is one TypeScript application: TanStack Start serves the workspace UI and authenticated server functions, PostgreSQL owns durable workspace state and background jobs, and separate worker processes perform mailbox sync and meeting intelligence. The upstream starter was a vanilla JavaScript project-management SPA; its pages, project views, overlays, and in-memory store were mapped onto the routes and data model below before the source was replaced.

## Decisions

- **Application:** TanStack Start with TanStack Router, React, TypeScript, Tailwind CSS, Shadcn/ui, TanStack Query, and TanStack Table. Use server functions for authenticated application operations. Keep the web runtime and worker runtime in the same TypeScript package with separate entry points.
- **Persistence:** PostgreSQL is authoritative for users, workspace membership, projects, issues, mail, calendar, meetings, agent runs, and job state. Drizzle owns schema definitions and committed SQL migrations. Use `workspace_id` on tenant-owned rows and check membership and role in every server operation.
- **Authentication:** Better Auth manages sessions, password or configured sign-in, and auth tables. Server functions obtain the session from the request and pass an authorized workspace context into feature services. Never trust a workspace ID supplied by the browser by itself.
- **Jobs:** Use pg-boss with PostgreSQL; Redis is not part of the deployment. The web app enqueues jobs and the worker entry point claims them. Use bounded retries, job idempotency keys, and durable mailbox checkpoints.
- **Email:** Use imapflow, mailparser, node-ical, and nodemailer against standard IMAP/SMTP only. Support Lark-hosted and custom-domain servers through user-provided connection settings. Do not add Lark Open Platform APIs or SDKs. Encrypt mailbox passwords with AES-256-GCM using a dedicated 32-byte key from the environment; include a ciphertext version so key rotation can be staged. Do not log secrets or full email bodies.
- **AI:** Call an OpenAI-compatible endpoint only from server/worker code. Keep the model, endpoint, and key configurable. Treat model output as untrusted structured suggestions and validate it before creating issues or meeting records. Email reply generation creates a draft only; sending requires a deliberate user action through the configured SMTP transport.
- **Calendar and meetings:** `calendar_events` is the unified calendar record for meetings, milestones, deadlines, and email-derived events. A meeting may point to a calendar event. Import ICS idempotently by workspace and UID, preserve timezone-aware instants, and expose ICS import/export. Due dates remain on issues and are included as calendar projections rather than copied into duplicate event rows.
- **Deployment:** Docker Compose runs the TanStack app, PostgreSQL, and a worker service from the same image with distinct commands. PostgreSQL health gates app/worker startup. Keep secrets in `.env`, document placeholders only in `.env.example`, and provide deterministic seed data.

## Runtime layout

```text
src/
  db/                 Drizzle client, schema, migrations, seed
  lib/                auth, authorization, crypto, mail, ICS, LLM helpers
  features/           workspace, project, issue, inbox, calendar, meeting, mailbox services
  server/             request context and TanStack server functions
  workers/            pg-boss bootstrap, mail sync, meeting brief/transcript jobs
  routes/             TanStack file routes and app shell
  components/         shared ZYT navigation, forms, tables, dialogs, task drawer
  features/*/ui/      feature-owned React panels and project views
```

Keep reads and writes in feature services, not in UI components. Query keys are workspace-scoped. Use database transactions for multi-row operations such as email ingestion, issue creation, and ICS event/meeting creation. Treat agent-run rows as an audit trail: record operation type, workspace, result, summary, safe metadata, and timestamps, never raw credentials.

## Data model

Required core tables are `workspaces`, `workspace_members`, `teams`, `projects`, `issues`, `calendar_events`, `meetings`, `mailboxes`, `emails`, and `agent_runs`, plus Better Auth tables. Add `issue_comments` and `activity_events` for the existing task drawer and Activity view. Use text UUIDs or native UUIDs consistently; all references are real foreign keys with intentional delete behavior.

- `workspaces`: id, name, unique slug, created/updated timestamps.
- `workspace_members`: workspace/user foreign keys, optional team, role, invite/join timestamps; unique workspace/user pair.
- `teams`: workspace, name, key, description; unique workspace/key.
- `projects`: workspace, optional team, unique workspace key, name, description, status, default view, start/target dates, timestamps.
- `issues`: workspace, optional project, unique workspace identifier, title/description, status, priority, optional assignee user and display name, due date, source type/reference, ordering, timestamps.
- `calendar_events`: workspace, optional project, kind, title/description, location/link, start/end instants, timezone, nullable ICS UID and source email; unique workspace/ICS UID when present.
- `meetings`: workspace, optional project and calendar event, source email, title, agenda, meeting URL, start/end, attendees, brief and generation time, transcript, summary, timestamps.
- `mailboxes`: workspace, optional project, label/address, IMAP/SMTP host/port/TLS settings, username, versioned encrypted password, automation flags, active state, last sync/checkpoint, timestamps.
- `emails`: mailbox, provider message ID, headers/addresses, bounded body text, ICS flag, triage state, draft reply, optional linked issue/meeting, received time; unique mailbox/message ID.
- `agent_runs`: workspace, run kind/status, concise summary, safe JSON metadata, start/finish times.
- `issue_comments` and `activity_events`: workspace and issue/member references, body or event data, timestamps; never rely on client-provided actor identity.

Index tenant lookups and common views: `(workspace_id, status)`, `(workspace_id, project_id, status)`, `(workspace_id, due_date)`, `(workspace_id, start_time)`, `(mailbox_id, received_at)`, `(workspace_id, started_at)`. Add checks for valid event ranges and bounded mailbox port values where supported. Use Drizzle migrations for every schema change.

## Product surface migration

Rebuild the existing starter surface in ZYT components and preserve the interaction model while replacing local mutable data with server-backed queries and mutations:

| Existing surface | ZYT route or feature |
|---|---|
| Home, overview | `/` dashboard and `/overview` |
| Inbox, notifications | `/inbox` unified email and agent-alert triage |
| My Tasks, task list | `/my-tasks` |
| Project index and project overview | `/projects` and `/projects/$projectId` |
| Board, list, table, calendar, timeline | Project subviews at `/projects/$projectId?view=board\|list\|table\|calendar\|timeline` |
| Workspace calendar and timeline | `/calendar` and `/timeline` |
| Members, teams | `/members`, `/teams` |
| Activity | `/activity` with agent-run audit entries |
| Task drawer, modals, popovers, context menu, command palette | Shared route-level overlays and dialogs |
| Settings/auth | `/settings`, Better Auth routes, mailbox settings at `/mailboxes` |
| Meeting intelligence | `/meetings` hub for upcoming meetings, briefs, transcripts, and extracted actions |

The old `src/core/store.js` and `src/data/seed.js` are replaced by server state and database seed data. Keep responsive layout, keyboard access, focus retention, filters, sorting, grouping, saved views, and drag/drop behavior where the current implementation supports them. Store user preferences locally only when they are presentation state, not business records.

## Worker flows

1. The mailbox settings UI calls an authenticated server function that validates the workspace role, tests the supplied IMAP/SMTP settings without persisting a password in plaintext, encrypts the password, and stores mailbox configuration.
2. The scheduler enqueues a mailbox sync using a unique mailbox/job key. The mail worker claims the mailbox checkpoint, connects to IMAP, parses unseen messages and ICS attachments, and writes the email plus any calendar event, meeting, or suggested issue in one transaction. Unique provider IDs and ICS UIDs make retries safe.
3. Triage calls the configured LLM with only the bounded content needed. Validate category, title, priority, and draft fields against schemas. `autoCreateIssue` and `autoDraftReply` gate their respective actions. Record a safe `agent_runs` summary.
4. Calendar/meeting changes enqueue brief generation for 15 minutes before the start. The meeting worker gathers the agenda and related open issues, writes a brief once per meeting revision, and records its run. Transcript extraction validates proposed action items before creating linked issues and a meeting summary.
5. The UI can explicitly send a saved draft via an authenticated server function and SMTP. Sending is never part of automatic email triage.

## Operational constraints

- No Next.js, Redis, Lark APIs, or Lark SDKs.
- No credentials or full message bodies in logs, run metadata, errors, or seed fixtures.
- Every server read/write checks session, workspace membership, and role; every DB query is tenant-scoped.
- Mail sync uses finite connection timeouts, per-mailbox concurrency limits, persisted cursors, retry backoff, and cleanup in `finally` paths.
- Errors and unsupported ICS content stay visible in Inbox/Activity with a recoverable status; malformed model output never mutates business records.
- Add `typecheck`, `db:generate`, `db:migrate`, `db:seed`, and production build commands. Acceptance verification is TypeScript typechecking, applying migrations to PostgreSQL, and a production build.
