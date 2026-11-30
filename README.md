# Gr8r Studio

Gr8r Studio is moving to the ZYT architecture: TanStack Start and React for the application, PostgreSQL and Drizzle for durable data, and Better Auth for sessions. This stage establishes the typed runtime and domain boundary. It does not port the existing demo screens or start mailbox and meeting workers.

## Requirements

- Node.js 22.12 or newer
- PostgreSQL 16
- npm

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, and a development-only `SEED_OWNER_PASSWORD`.
3. Generate 32-byte secrets with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Use one value for `BETTER_AUTH_SECRET`; use another for `CREDENTIAL_ENCRYPTION_KEY`.
4. Run `npm run db:generate`, then `npm run db:migrate`.
5. Run `npm run db:seed` to create the Gr8r Studio demo workspace.
6. Run `npm run dev` to start TanStack Start at `http://localhost:3000`.

The demo owner account uses `SEED_OWNER_EMAIL` and `SEED_OWNER_PASSWORD`. Other seeded member profiles are workspace records without sign-in credentials. The inactive demo mailbox has an encrypted placeholder credential and cannot connect to a real mail server.

## Commands

```bash
npm run dev          # TanStack Start development server
npm run typecheck    # TypeScript check
npm run build        # production build
npm run start        # run the Nitro Node.js server after a build
npm run db:generate  # generate SQL from src/db/schema.ts
npm run db:migrate   # apply generated Drizzle migrations
npm run db:seed      # idempotently populate development workspace data
```

`DATABASE_URL` is read by Drizzle and the server only. Better Auth uses PostgreSQL through the Drizzle adapter and serves its handlers at `/api/auth/*`. `CREDENTIAL_ENCRYPTION_KEY` must decode from base64 to exactly 32 bytes; mailbox passwords are encrypted with AES-256-GCM before insertion and are never selected into mailbox function responses.

## Foundation modules

```text
src/routes/         TanStack file routes and the Better Auth handler
src/contracts/      Zod input contracts shared across server functions
src/server/         Database, authentication, authorization, and domain functions
src/db/schema.ts    Better Auth and workspace-scoped application schema
src/db/seed.ts      Idempotent local development seed path
drizzle/            Generated PostgreSQL migrations
```

Every private server function checks the authenticated session and workspace membership. Project reads also enforce project visibility. Composite foreign keys include the workspace ID for cross-entity references so a valid UUID from another workspace cannot be attached accidentally.

The prior JavaScript demo modules remain in `src/pages`, `src/views`, and related folders as migration references. They are no longer the application entry point; later stages can port them onto Query-backed React routes.
