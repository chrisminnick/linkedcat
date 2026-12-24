# Beta hosting on Render and Neon: design

Status: **approved 2026-12-24**. Date: 2026-12-24.

## Intent

Put LinkedCat online so a few invited beta testers can use it, on free services,
built so that growing later means changing plans and settings rather than
redesigning the app.

### Goals

- Testers can sign up with an invite code and use every existing feature.
- Accounts, posts, sessions and photos survive restarts, redeploys and idle spin-down.
- The web container holds no state, so it can be resized or run as several instances.
- Pushing to `main` deploys only when all checks pass.
- Local development and tests use the same kind of database as the hosted site.

### Non-goals

- Email of any kind, including self-service password reset and email verification.
- MongoDB, object storage, a CDN, a custom domain, staging, or paid plans.
- Image resizing, notifications, and the D9 non-goals.
- Rate limiting of sign-in and sign-up. Needed before sign-up is opened to everyone.
- Moving existing local data. There is no `dev.db` or `uploads/` to move.

### What would make this a failure

- Losing testers' data, or a test command wiping the hosted database.
- Strangers signing up during the beta.
- Secrets in the repository, which is public.

## Approaches considered

The user chose Render, Neon Postgres and photos in Postgres.

| Choice   | Picked                        | Alternatives and why not                                                                                                                                                                                         |
| -------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | Neon Postgres                 | **MongoDB Atlas:** Prisma 7 does not support MongoDB, and IDs, SQL and migrations would all change. **Render Postgres:** the free one expires after 30 days. **SQLite:** Render's free disk is wiped on restart. |
| Photos   | Postgres, behind an interface | **Object storage (R2):** better at scale, but a third service to run for a handful of testers. **Render disk:** paid, and ties the app to one instance.                                                          |

## Architecture

```text
Browser --HTTPS--> Render proxy --HTTP--> container (Express, no local state)
                                              |
                                              +--> Neon Postgres
                                                   app data, sessions, photos
```

Render and Neon should be in the same region: Oregon and AWS `us-west-2`.

## Design

### 1. Postgres replaces SQLite everywhere

- Change the Prisma provider to `postgresql` and use `@prisma/adapter-pg`. It works
  with both Neon and local Postgres.
- Replace the ten SQLite migrations with one Postgres baseline. The old ones stay in
  git history.
- `DATABASE_URL` is the connection the app uses (Neon's pooled address).
  `DIRECT_DATABASE_URL` is used by the Prisma CLI for migrations (Neon's direct
  address), and falls back to `DATABASE_URL` locally.
- `DATABASE_URL` is required in production; the app refuses to start without it.

Behaviour that must stay the same, because Postgres differs from SQLite:

| Difference                                                 | What to do                                                                                                                                                                                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text sorting and `lower()` depend on the database's locale | Declare `User.displayName`, `User.city` and `Cat.name` with `COLLATE "C"` in the baseline migration. Search and directory queries must fold case the same way on both the column and the search text. |
| `instr()` does not exist                                   | Use `strpos()`, so `%` and `_` stay ordinary characters.                                                                                                                                              |
| Text cannot contain a NUL character                        | Reject form fields and query values containing one with a 400 page, not a 500.                                                                                                                        |
| Integer IDs are 32-bit                                     | `parseId` and the category form and filter accept up to 15 digits. IDs above 2,147,483,647 must behave as not found or invalid, not cause a 500.                                                      |
| Transactions really run at the same time                   | See below.                                                                                                                                                                                            |

**Crossing approvals.** If two owners approve each other's requests at the same
moment, each transaction deletes its own request and then the other's. Postgres can
deadlock on that; SQLite could not. `sendRequest` and `approveRequest` will first take
a transaction-level advisory lock on the owner pair, ordered by `pairOf`. That lock
type also works through Neon's pooler. A test approves both at once, repeatedly, and
expects exactly one connection, no remaining requests and no errors.

### 2. Photos in Postgres

- New `Photo` table: `filename` (primary key), `bytes`, `createdAt`.
  `User.photoFilename` stays as the pointer.
- New `PhotoStore` interface with `save`, `read` and `remove`, and one
  Postgres implementation. `createApp` takes a photo store instead of `uploadDir`,
  and `UPLOAD_DIR` goes away.
- Unchanged: the 5 MB limit, type checking from bytes, random filenames, sign-in
  required, URLs, cache headers, and keeping the old photo if a save fails.
- No other query may load `bytes`.

Moving to object storage later means one new implementation and a one-time copy.

### 3. Changes needed to run behind Render

- **Trust the proxy** (one hop) in production. Without this, `express-session` sees
  plain HTTP, never sends the secure cookie, and nobody can sign in.
- **Shut down cleanly** on `SIGTERM`: stop accepting requests, finish current ones,
  close the database connection.
- `/health` stays free of database calls, so health checks do not keep Neon awake.

### 4. Invite codes

- When `INVITE_CODE` is set, the sign-up form shows a required "Invite code" field.
  One shared code covers all testers; changing the setting retires it.
- A missing or wrong code re-renders the form with status 400 and an explanation. It is
  checked before anything else, so the form does not reveal which emails have accounts.
- In production the app refuses to start unless either `INVITE_CODE` is set or
  `OPEN_SIGNUP=true`. Forgetting the setting cannot open the site by accident.
- `admin:create` does not need a code. Locally the field is off by default.

### 5. Password reset command

```sh
NEW_PASSWORD='...' npm run password:reset -- --email tester@example.com
```

- Applies the normal password rule and reports an unknown email.
- Signs that owner out everywhere. To support this, `Session` gains an indexed,
  nullable `userId`, filled in by the session store.

### 6. Container and deployment

- **`Dockerfile`:** Debian-slim Node 24, production dependencies only, Prisma client
  generated at build time, non-root user. `tsx` and `prisma` move to `dependencies`,
  because the running container needs both. A `.dockerignore` keeps out `.env*`,
  `.git`, databases and test output.
- **Container start:** apply pending migrations, then start the server. Render's
  pre-deploy step is paid-only. A failed migration stops the new version from starting.
  On a paid plan, move migrations to the pre-deploy step.
- **Seeding is not part of startup.** The seed recreates any default category that is
  missing by name, so running it on each wake-up would undo an admin's renames and
  deletions. It is run once, during setup.
- **`render.yaml`:** one free Docker web service, health check `/health`, deploy after
  checks pass. `SESSION_SECRET` is generated by Render. `DATABASE_URL`,
  `DIRECT_DATABASE_URL` and `INVITE_CODE` are entered in the dashboard.
- **GitHub Actions**, on pull requests and `main`: lint, typecheck, unit and integration
  tests and e2e tests against a Postgres service, then build the image and check that
  it starts and answers `/health`.

Migrations must work with the previous version of the code still running, since old
and new overlap during a deploy.

### 7. Local development and tests

- `compose.yaml` runs Postgres, with separate development, test and e2e databases.
  Any other Postgres works too by setting the URLs.
- **This Mac has neither Docker nor Postgres installed.** Docker Desktop or OrbStack is
  recommended, because it also lets you run the production image locally.
- Commands that wipe data refuse to run unless the host is local and the database name
  ends in `_test` or `_e2e`. This covers `resetDatabase` and both test setups.
- Test files still run one at a time.

## One-time setup (done by the user, documented in the README)

1. Create the Neon project and copy the pooled and direct addresses.
2. Create the Render Blueprint from the repository and enter the three settings.
3. From the laptop, using the Neon address: run the seed, then `admin:create`. Render's
   free plan has no shell.
4. Send testers the URL and invite code, and mention the slow first visit.

## Limits to know about

- After 15 idle minutes the next visit takes about a minute.
- Render's free service has 512 MB of memory and a small CPU share, so signing in and
  signing up, which hash passwords, may feel slow.
- Neon's free plan holds 1 GB: about 200 photos at the 5 MB maximum, more in practice.
- Take a `pg_dump` before risky changes. Automated backups are not included.

## Growing later

| When                               | Change                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| The slow first visit is a nuisance | Paid Render instance; move migrations to pre-deploy                              |
| More traffic                       | More instances, with no code change                                              |
| Photos approach the storage limit  | Object storage behind `PhotoStore`                                               |
| Sign-up opens to everyone          | Rate limiting, email verification, email password reset, then `OPEN_SIGNUP=true` |

## Done when

- Lint, typecheck, and all existing and new tests pass on Postgres, locally and in CI.
- New tests cover invite codes, password reset, crossing approvals, NUL characters,
  oversized IDs, secure cookies behind a proxy, and the data-wipe guard.
- On the live site, a tester can sign up with the code, sign in, upload a photo and
  post. All of it is still there after a redeploy.
- Sign-up without the code is refused on the live site.
- `README.md`, `CLAUDE.md` and `.env.example` match, and `plan.md` records decisions that
  replace N8 (hosting) and update N5 (command-line password reset).

## Left to the builder

File and module names, exact wording of messages, connection pool size, base image
patch version, and how the baseline migration is generated, as long as the behaviour
above holds.
