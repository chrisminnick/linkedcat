# LinkedCat

A web app where cat owners connect, share updates about their cats, and find
cat-related products and services. See `spec.md` (requirements), `plan.md`
(implementation plan) and `progress.json` (task status).

## Requirements

- Node.js 22 or later
- npm

## Setup

```sh
npm ci
npx playwright install chromium   # browser for end-to-end tests
npm run db:setup                  # create dev.db from migrations, then seed it
```

`npm ci` also generates the Prisma client (`src/generated/`, not committed).

## Database

SQLite through Prisma 7. `DATABASE_URL` defaults to `file:./dev.db`
(see `.env.example`).

```sh
npm run db:migrate                 # apply pending migrations
npm run db:seed                    # load reference data (safe to re-run)
npm run db:migrate:new -- --name x # write a new migration from schema changes
```

Tests use a separate `test.db`, rebuilt from migrations at the start of each
`npm test` run. `tests/helpers/reset-db.ts` empties every table between tests.

## Run

```sh
npm start        # http://localhost:3000 (set PORT to change)
npm run dev      # restart on file changes
```

`GET /health` returns a page confirming the app is running. Every other page
except sign-up (`/register`) and sign-in (`/sign-in`) requires signing in.

Profile photos are stored in `UPLOAD_DIR` (default `./uploads`, not committed)
and served only to signed-in owners.

Set `SESSION_SECRET` when `NODE_ENV=production`; the app refuses to start
without it. Sessions are stored in the database and last 7 days.

## Admins

Create the first admin from the command line. The password follows the
sign-up rules; pass it in `ADMIN_PASSWORD` to keep it out of shell history.

```sh
ADMIN_PASSWORD='...' npm run admin:create -- --email you@example.com --name "Your Name"
```

If the email already has an account, it is promoted to admin and its password
is left unchanged. Admins promote other owners at `/admin/owners`.

## Quality gates

```sh
npm run lint       # ESLint + Prettier check
npm run typecheck  # TypeScript, no emit
npm test           # unit and integration tests (Vitest)
npm run e2e        # browser tests (Playwright; starts the app on port 3100 with a fresh e2e.db)
```
