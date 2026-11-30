# ZYT Autopilot

ZYT Autopilot combines workspace and project management, email triage, calendar events, and meeting intelligence in one TypeScript application. The web app uses TanStack Start and PostgreSQL; pg-boss stores background jobs in that same PostgreSQL database.

## Local setup

Requirements: Node.js 22.12 or newer, npm, and Docker Compose.

1. Copy `.env.example` to `.env`.
2. Set unique secrets before starting the app. Generate `CREDENTIAL_ENCRYPTION_KEY` with `openssl rand -hex 32`; set `BETTER_AUTH_SECRET` to a separate random value of at least 32 characters.
3. To run the full containerized stack, run `docker compose up --build app worker`. Compose starts PostgreSQL, applies migrations, then starts the app and job worker.
4. For local development, run `npm ci`, start PostgreSQL with `docker compose up -d postgres`, apply the database schema with `npm run db:migrate`, then run `npm run dev` and open `http://localhost:3000`.
5. Optionally seed a demo workspace. Set `ZYT_SEED_PASSWORD` to a unique password of at least 12 characters, then run `npm run db:seed`.

To run the mail and meeting job consumers locally, start a second terminal with `npm run worker`.

## Commands

- `npm run dev` — TanStack Start development server
- `npm run typecheck` — TypeScript check
- `npm run db:generate` — create a Drizzle migration from schema changes
- `npm run db:migrate` — apply committed migrations
- `npm run db:seed` — add sample workspace data
- `npm run worker` — start PostgreSQL-backed mail and meeting workers
- `npm run build` — production build
- `npm run start` — serve the production build

## Mail and AI configuration

Mailbox settings accept standard IMAP and SMTP host, port, TLS, username, and password values. Passwords are encrypted with AES-256-GCM before storage. Configure an optional OpenAI-compatible endpoint with `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`; without a key, email is saved and can still be triaged manually. Automated email processing may create issues and reply drafts when enabled in mailbox settings. Sending a reply always requires a member action.

ZYT does not require Redis or provider-specific mail APIs. See [docs/ZYT-ARCHITECTURE.md](docs/ZYT-ARCHITECTURE.md) for the data model, migration map, and worker flows.
