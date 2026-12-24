# LinkedCat

A web app where cat owners connect, share updates about their cats, and find
cat-related products and services. See `spec.md` (requirements), `plan.md`
(implementation plan), `progress.json` (task status) and
`docs/acceptance-review.md` (final acceptance run, failure-case coverage and
scope review). It runs locally, or on Render with a Neon Postgres database
(see [Hosting](#hosting)).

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
- Docker (Docker Desktop or OrbStack), for the local Postgres database

## Setup

```sh
npm ci
npx playwright install chromium   # browser for end-to-end tests
docker compose up -d --wait       # local Postgres
npm run db:setup                  # create the tables, then seed them
ADMIN_PASSWORD='Choose1Strong' npm run admin:create -- --email you@example.com --name "Your Name"
npm start                         # http://localhost:3000
```

The seed adds three top-level listing categories (Pet services, Pet
products, Pet questions) and 14 subcategories.

`npm ci` also generates the Prisma client (`src/generated/`, not committed).

## Settings

Settings come from the environment. Nothing loads `.env` files; `.env.example`
only lists what is available.

| Setting               | Default             | Purpose                                                          |
| --------------------- | ------------------- | ---------------------------------------------------------------- |
| `DATABASE_URL`        | the local database  | Postgres connection. Required in production.                     |
| `DIRECT_DATABASE_URL` | `DATABASE_URL`      | Connection for migrations, which cannot use a connection pooler. |
| `PORT`                | `3000`              | Port to listen on.                                               |
| `SESSION_SECRET`      | a development value | Signs session cookies. Required in production.                   |
| `INVITE_CODE`         | none                | When set, people need this code to sign up.                      |
| `OPEN_SIGNUP`         | none                | `true` allows production to run without an invite code.          |

In production (`NODE_ENV=production`) the app refuses to start until it has a
database, a session secret, and either an invite code or `OPEN_SIGNUP=true`.

## Database

Postgres 18 through Prisma 7. `docker compose up -d --wait` starts a local one;
its data is kept between restarts.

```sh
npm run db:migrate                 # apply pending migrations
npm run db:seed                    # load reference data
npm run db:migrate:new -- --name x # write a new migration from schema changes
```

The seed adds any default category that is missing, so running it again brings
back defaults that an admin has renamed or deleted.

Tests use separate databases, `linkedcat_test` and `linkedcat_e2e`, recreated at
the start of each run. Commands that wipe data refuse to touch a database unless
it is on this computer and its name ends in `_test` or `_e2e`.

## Run

```sh
npm start        # http://localhost:3000 (set PORT to change)
npm run dev      # restart on file changes
```

`GET /health` returns a page confirming the app is running. Every other page
except sign-up (`/register`) and sign-in (`/sign-in`) requires signing in.

Profile photos and sessions are stored in the database. Photos are served only
to signed-in owners, and sessions last 7 days.

## Admins

Create the first admin from the command line. The password follows the
sign-up rules; pass it in `ADMIN_PASSWORD` to keep it out of shell history.

```sh
ADMIN_PASSWORD='...' npm run admin:create -- --email you@example.com --name "Your Name"
```

Passwords need at least 8 characters, including a number and an uppercase
letter. If the email already has an account, it is promoted to admin and its password
is left unchanged. Admins promote other owners at `/admin/owners`.

There is no email, so an owner who forgets their password needs you to reset it
(N12). This also signs them out everywhere:

```sh
NEW_PASSWORD='...' npm run password:reset -- --email owner@example.com
```

There is no email verification or account deletion (N5).

## Quality gates

```sh
npm run lint       # ESLint + Prettier check
npm run typecheck  # TypeScript, no emit
npm test           # unit and integration tests (Vitest)
npm run e2e        # browser tests (Playwright; starts the app on port 3100 with a fresh database)
```

GitHub Actions runs all of these on pull requests and on `main`. It also builds
the production image and tests it with `scripts/smoke-container.sh`. To do that
locally:

```sh
docker build -t linkedcat:local .
scripts/smoke-container.sh linkedcat:local
```

## Hosting

The app runs as a Docker container on Render's free plan, with all of its data in
Neon Postgres. The container keeps nothing on disk. Pushing to `main` deploys once
the GitHub checks pass, and the container applies pending migrations as it starts.

### First-time setup

1. **Neon:** create a Postgres 18 project in AWS US West (Oregon). Copy both
   connection strings: pooled (its host contains `-pooler`) and direct.
2. **Render:** create a Blueprint from this repository. Enter the pooled string as
   `DATABASE_URL`, the direct one as `DIRECT_DATABASE_URL`, and choose an
   `INVITE_CODE`. Render generates `SESSION_SECRET`.
3. **Categories and first admin:** once the first deploy is live, run these on your
   computer. Render's free plan has no shell. The first line waits for you to paste
   the direct string, and keeps it out of your shell history. Each command prints
   the server it is using: check that it is Neon, not `localhost`.

   ```sh
   read -rs DATABASE_URL && export DATABASE_URL
   npm run db:seed        # once only
   ADMIN_PASSWORD='...' npm run admin:create -- --email you@example.com --name "Your Name"
   unset DATABASE_URL
   ```

4. Send testers the address and the invite code.

To reset a tester's password, use the same `read` line, then `password:reset`, then
`unset DATABASE_URL`. Don't skip the `unset`: until you do, every command in that
terminal uses the live database.

### Good to know

- After 15 idle minutes the site sleeps, and the next visit takes about a minute.
- The free service is small, so signing in and signing up can feel slow.
- Neon's free plan holds 1 GB, or about 200 photos at the 5 MB maximum.
- Neon's free plan also allows 5 GB of data transfer a month, then pauses the
  database, and the site with it, until the next month. Viewing photos uses most of it.
- To stop new sign-ups with an old code, change `INVITE_CODE` in Render.
- There are no automatic backups. Take one before risky changes, with the direct
  string in `DATABASE_URL`. The file holds everyone's data, so keep it out of this
  folder:

  ```sh
  docker run --rm -e DATABASE_URL postgres:18 sh -c 'pg_dump "$DATABASE_URL"' > ~/linkedcat-backup.sql
  ```

- Before opening sign-up to everyone, add rate limiting, email verification and
  self-service password reset.
