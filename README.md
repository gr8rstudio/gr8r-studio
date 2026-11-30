# ZYT Workspace

ZYT brings project work, email triage, calendar events, and meeting notes into one workspace. The web client uses React with TanStack Router, Query, and Table. A Hono API, Better Auth, Drizzle, and PostgreSQL power the server; pg-boss runs mail and meeting jobs from the same database.

## Run locally

Use Node.js 22.12 or newer and PostgreSQL 16 or newer.

```sh
npm install
Copy-Item .env.example .env   # PowerShell; use `cp .env.example .env` on macOS/Linux
# Set BETTER_AUTH_SECRET and CREDENTIAL_ENCRYPTION_KEY in .env before starting.
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

The app opens at `http://localhost:5173`. The API listens on port `3001` during development. Without a signed-in account or a reachable database, the client opens with a local preview workspace; preview edits stay in this browser.

The seed account uses `SEED_OWNER_EMAIL` and `SEED_OWNER_PASSWORD`. Change both before running the seed in any shared environment.

## Production and containers

```sh
npm run build
npm run start
```

For Docker Compose, copy `.env.example` to `.env`, set strong secrets and any LLM credentials, then run `docker compose up --build`. Compose starts the app and PostgreSQL 16; no Redis service is used.

## Mail and meeting automation

Mailboxes use ordinary IMAP and SMTP host, port, username, and password settings. The server encrypts saved passwords with AES-256-GCM. Incoming mail can create linked issues, parse `.ics` invitations into calendar events and meetings, and save LLM-generated reply drafts. A person must approve a draft before the worker sends it. Meeting jobs prepare briefs shortly before a meeting and can turn transcript actions into issues.

Set `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` for classification and meeting summaries. When no LLM key is configured, mail uses a small rule-based classifier and meeting actions return a clear configuration error.

## Database commands

```sh
npm run db:generate
npm run db:migrate
npm run db:seed
```

`src/db/schema.ts` is the Drizzle source schema. Generated SQL migrations live in `drizzle/`.
