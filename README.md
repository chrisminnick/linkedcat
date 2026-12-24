# LinkedCat

A web app where cat owners connect, share updates about their cats, and find
cat-related products and services. See `spec.md` (requirements), `plan.md`
(implementation plan), `progress.json` (task status) and
`docs/acceptance-review.md` (final acceptance run, failure-case coverage and
scope review). Version 1 runs locally only (N8).

## What it does

- **Accounts:** sign up with email, password and display name; sign in and out.
- **Profiles:** owner name, cats, a US state and city, and a photo.
  Find owners by search (`/owners/search`) or by the state/city directory
  (`/directory`).
- **Connections:** request, approve, deny, cancel and disconnect
  (`/connections`, `/connections/requests`).
- **Updates:** text updates of up to 2,000 characters. The home feed shows your
  own and your connections' updates, newest first. Authors edit and delete
  their own.
- **Listings:** products, services and questions in categories
  (`/listings`), filtered by category, with a details page. Owners manage
  their own listings; admins manage any.
- **Moderation:** a local rule-based spam check holds likely spam for review.
  The author sees it as "Pending review"; nobody else sees it until an admin
  approves it.
- **Admin pages:** promote owners (`/admin/owners`), manage categories
  (`/admin/categories`; only empty categories can be deleted) and review held
  content (`/admin/moderation`).

## Requirements

- Node.js 22 or later
- npm

## Setup

```sh
npm ci
npx playwright install chromium   # browser for end-to-end tests
npm run db:setup                  # create dev.db from migrations, then seed it
ADMIN_PASSWORD='Choose1Strong' npm run admin:create -- --email you@example.com --name "Your Name"
npm start                         # http://localhost:3000
```

The seed adds three top-level listing categories (Pet services, Pet
products, Pet questions) and 14 subcategories.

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

Passwords need at least 8 characters, including a number and an uppercase
letter. If the email already has an account, it is promoted to admin and its password
is left unchanged. Admins promote other owners at `/admin/owners`.
There is no password reset, email verification or account deletion in
version 1 (N5).

## Quality gates

```sh
npm run lint       # ESLint + Prettier check
npm run typecheck  # TypeScript, no emit
npm test           # unit and integration tests (Vitest)
npm run e2e        # browser tests (Playwright; starts the app on port 3100 with a fresh e2e.db)
```
