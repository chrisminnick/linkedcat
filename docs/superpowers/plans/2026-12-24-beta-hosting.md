# Beta Hosting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run LinkedCat for invited beta testers in a stateless container on Render's free plan, with all data in Neon Postgres.

**Architecture:** Postgres replaces SQLite in every environment through `@prisma/adapter-pg`. Photos move into Postgres behind a `PhotoStore` interface, so the container keeps nothing on disk. GitHub Actions gates automatic Render deploys.

**Tech Stack:** Node 24, Express 5, EJS, Prisma 7.10.1, Postgres 18, Vitest, Playwright, Docker, GitHub Actions, Render, Neon.

**Spec:** `docs/superpowers/specs/2026-12-24-beta-hosting-design.md`

## Global Constraints

- Prisma packages are pinned at exactly `7.10.1`, including `@prisma/adapter-pg`.
- Postgres major version is 18 locally, in CI and on Neon. (Planned as 17; changed on 2026-12-24 to match the Neon project.)
- The repository is public: no secrets in any committed file.
- Never read or edit `.env*` files; the user's settings forbid it. Task 9 gives the user the text to paste.
- Domain functions take `prisma` first and return `{ ok: false, ... }` for expected failures (`CLAUDE.md`).
- Never run two Vitest processes at once.
- No email, object storage, rate limiting or image resizing.
- Work on branch `beta-hosting`. Do not push without the user's go-ahead.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **Neon closes idle connections:** the next request works and the process does not crash (Task 1).
2. **A database URL that looks local but is not**, such as `localhost/x_test?host=neon.tech`: wiping is refused (Task 1).
3. **Accented names:** searching for `Élan` finds an owner named `Élan` (Task 1).
4. **Absurd page numbers**, such as `?page=2147483647`: an ordinary 200 page, not a 500 (Task 2).
5. **Invite code pasted with spaces, or alongside another mistake:** spaces are ignored, and the code stays in the re-rendered form (Task 6).

## File map

| File                                                                     | Responsibility                               |
| ------------------------------------------------------------------------ | -------------------------------------------- |
| `compose.yaml`                                                           | Local Postgres                               |
| `src/config.ts`                                                          | All settings and their production checks     |
| `src/ids.ts`                                                             | Parsing database ids                         |
| `src/reject-nul.ts`                                                      | Middleware refusing NUL characters           |
| `src/profiles/photo-store.ts`                                            | `PhotoStore` and its Postgres implementation |
| `src/accounts/invite.ts`                                                 | Checking invite codes                        |
| `src/accounts/password-reset.ts`, `scripts/password-reset.ts`            | Reset rule and its command                   |
| `tests/helpers/disposable-db.ts`, `scripts/e2e-db.ts`                    | Wipe guard, recreating test databases        |
| `Dockerfile`, `.dockerignore`, `render.yaml`, `.github/workflows/ci.yml` | Packaging and deployment                     |

## Before Task 1

- [ ] The user has installed Docker Desktop or OrbStack; `docker compose version` succeeds.
- [ ] `git switch -c beta-hosting`, then commit the spec and this plan as `Plan beta hosting on Render and Neon`.
- [ ] `npm ci` and `npx playwright install chromium`.
- [ ] Baseline on SQLite: `npm run lint && npm run typecheck && npm test && npm run e2e` all pass. Record the test counts.

---

### Task 1: Move from SQLite to Postgres

**Files:**

- Create: `compose.yaml`, `tests/helpers/disposable-db.ts`, `scripts/e2e-db.ts`, `prisma/migrations/<timestamp>_postgres_baseline/migration.sql`
- Delete: the ten existing `prisma/migrations/20261223*` folders
- Modify: `package.json`, `prisma/schema.prisma`, `prisma/migrations/migration_lock.toml`, `prisma.config.ts`, `src/config.ts`, `src/db.ts`, `src/profiles/search.ts`, `src/profiles/directory.ts`, `src/listings/categories.ts` (comment naming SQLite), `tests/global-setup.ts`, `tests/helpers/reset-db.ts`, `vitest.config.ts`, `playwright.config.ts`
- Test: `tests/unit/config.test.ts`, `tests/unit/disposable-db.test.ts`, `tests/integration/database.test.ts`, `tests/integration/search.test.ts`, `tests/integration/directory.test.ts`

**Interfaces — produces:**

- `databaseUrl(): string` — `DATABASE_URL`, else the dev default; throws in production when unset
- `directDatabaseUrl(): string` — `DIRECT_DATABASE_URL`, else `databaseUrl()`
- `assertDisposableDatabase(url: string): void` — throws unless safe to wipe
- `recreateDatabase(url: string): Promise<void>` — guard, then drop and create

Database URLs are `postgresql://linkedcat:linkedcat@localhost:5432/` followed by `linkedcat_dev`, `linkedcat_test` or `linkedcat_e2e`. `TEST_DATABASE_URL` and `E2E_DATABASE_URL` override the last two.

- [ ] **Step 1: Add local Postgres.** `compose.yaml` has one `db` service: image `postgres:18`, user, password `linkedcat`, database `linkedcat_dev`, port `127.0.0.1:5432:5432`, a named volume, and a `pg_isready` health check. Run `docker compose up -d --wait`. Expected: `db` is healthy.

- [ ] **Step 2: Write the failing unit tests** (use `vi.stubEnv`).

```ts
// config.test.ts
it('uses the local database by default'); // databaseUrl() ends with '/linkedcat_dev'
it('requires DATABASE_URL in production'); // throws 'DATABASE_URL must be set in production.'
it('uses DIRECT_DATABASE_URL for migrations, falling back to DATABASE_URL');

// disposable-db.test.ts
it.each([
  'postgresql://u:p@localhost:5432/linkedcat_test',
  'postgresql://u:p@127.0.0.1:5432/linkedcat_e2e',
])('allows %s', (url) => expect(() => assertDisposableDatabase(url)).not.toThrow());
it.each([
  'postgresql://u:p@localhost:5432/linkedcat_dev',
  'postgresql://u:p@ep-x.us-west-2.aws.neon.tech/linkedcat_test',
  'postgresql://u:p@localhost:5432/linkedcat_test?host=ep-x.neon.tech',
  'not a url',
])('refuses %s', (url) => expect(() => assertDisposableDatabase(url)).toThrow('Refusing to wipe'));
```

- [ ] **Step 3: Run them.** `npx vitest run tests/unit/config.test.ts tests/unit/disposable-db.test.ts`. Expected: FAIL, missing exports.

- [ ] **Step 4: Switch dependencies and configuration.**
  - Replace `@prisma/adapter-better-sqlite3` with `@prisma/adapter-pg@7.10.1`; add dev dependencies `pg` and `@types/pg`.
  - Schema provider becomes `postgresql`; `db.ts` uses `new PrismaPg({ connectionString: url })`; `prisma.config.ts` uses `directDatabaseUrl()`.
  - The guard accepts hosts `localhost`, `127.0.0.1` and `[::1]` only, database names ending `_test` or `_e2e` only, and refuses any `host` or `hostaddr` query parameter.
  - `recreateDatabase` connects to the `postgres` database on the same server and runs `DROP DATABASE IF EXISTS ... WITH (FORCE)` and `CREATE DATABASE`, quoting the name with `pg.escapeIdentifier`.

- [ ] **Step 5: Create the baseline migration.** Delete the old folders, set `migration_lock.toml` to `postgresql`, then generate SQL with `npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script`. Hand-edit three columns, with a comment saying why: `User.displayName`, `User.city` and `Cat.name` become `TEXT COLLATE "C"`, keeping their existing nullability.

- [ ] **Step 6: Port the test setup.**
  - `vitest.config.ts` sets both `DATABASE_URL` and `DIRECT_DATABASE_URL` to the test URL, so a Neon address in the shell is never used. It also sets `INVITE_CODE` to `''`. `playwright.config.ts` does the same with the e2e URL.
  - `global-setup.ts` calls `recreateDatabase`, then `prisma migrate deploy` with both variables set to the test URL.
  - `e2e:server` becomes `tsx scripts/e2e-db.ts && prisma migrate deploy && prisma db seed && tsx src/server.ts`. `e2e-db.ts` calls `recreateDatabase(databaseUrl())`.
  - `resetDatabase` calls `assertDisposableDatabase(databaseUrl())`, lists `public` tables from `pg_tables` except `_prisma_migrations`, and empties them with one `TRUNCATE ... RESTART IDENTITY CASCADE`.

- [ ] **Step 7: Write the failing behaviour tests.**

```ts
// search.test.ts
it('finds accented names'); // owner 'Élan'; q=Élan -> ['Élan']
it('sorts names by code point'); // 'alma kit', 'Zoe kit'; q=kit -> ['Zoe kit', 'alma kit']
// directory.test.ts
it('opens a city with an accented name'); // city 'Española', NM -> 200 and lists its owner
// database.test.ts: a separate client terminates the app client's backends with
// pg_terminate_backend, filtered to current_database() and pid <> pg_backend_pid()
it('recovers when the server closes idle connections'); // the next prisma.user.count() resolves
```

- [ ] **Step 8: Port the raw SQL.** Use `strpos` for `instr`. Pass the search text trimmed but not lowercased, and fold both sides in SQL: `lower(column)` against `lower(${q}::text COLLATE "C")`. Use the same form for `city`. Update the comments that describe SQLite. If the recovery test fails, handle it with the adapter's pool error option, not a retry loop.

- [ ] **Step 9: Verify everything.** `npm run db:setup && npm run lint && npm run typecheck && npm test && npm run e2e`. Expected: all pass, with counts at least the baseline plus the new tests. `git grep -il sqlite -- src tests scripts prisma package.json` prints nothing.

- [ ] **Step 10: Commit** as `Move from SQLite to Postgres`.

---

### Task 2: Refuse input that Postgres cannot store

**Files:**

- Create: `src/ids.ts`, `src/reject-nul.ts`
- Modify: `src/routes/params.ts`, `src/listings/validation.ts`, `src/listings/listings.ts`, `src/listings/browse.ts`, `src/app.ts`
- Test: `tests/unit/ids.test.ts`, `tests/integration/bad-input.test.ts`

**Interfaces — produces:** `MAX_ID = 2_147_483_647`; `parseId(value: string | undefined): number | null` in `src/ids.ts`, re-exported by `params.ts`; `rejectNul: RequestHandler`.

- [ ] **Step 1: Write the failing tests.**

```ts
// ids.test.ts
expect(parseId('2147483647')).toBe(2147483647);
expect(parseId('2147483648')).toBeNull();
expect(pageNumber('2147483647')).toBe(100_000);

// bad-input.test.ts, signed in as Tom
it.each(['/owners/2147483648', '/listings/2147483648'])('%s is not found'); // 404
it.each(['/?page=2147483647', '/listings?page=2147483647', '/owners/search?q=a&page=2147483647'])(
  '%s is an ordinary page',
); // 200
it('treats an oversized category filter as unknown'); // /listings?category=2147483648 -> same status as category=999999
it('rejects an oversized category on the listing form'); // 400, 'Choose a category from the list.'
it.each(['/owners/search?q=a%00b', '/directory/TX/a%00b'])('%s is refused'); // 400
it('refuses a NUL in a form field'); // POST /updates text 'a\0b' -> 400, no update stored
```

- [ ] **Step 2: Run them.** `npx vitest run tests/unit/ids.test.ts tests/integration/bad-input.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Move `parseId` to `src/ids.ts` with the upper bound, and use it in place of the three hand-written category id checks. `pageNumber` caps at 100,000. `rejectNul` checks `req.originalUrl` for `%00` and every string in `req.body` for `\0`, then renders `error` with status 400, title `Request refused`, message `That contains a character we cannot accept. Remove it and try again.` Mount it right after `loadCurrentUser`, so the page header renders normally.

- [ ] **Step 4: Verify** with the Step 2 command, then `npm test`. Expected: PASS.

- [ ] **Step 5: Commit** as `Refuse ids and characters Postgres cannot store`.

---

### Task 3: Make connection approvals safe under concurrency

**Files:**

- Modify: `src/connections/connections.ts`
- Test: `tests/integration/approve-deny.test.ts`

**Interfaces — produces:** `lockPair(tx: Prisma.TransactionClient, a: number, b: number): Promise<void>`

- [ ] **Step 1: Write the failing test** in `A15: crossing requests`.

```ts
it('survives many simultaneous crossing approvals', async () => {
  // Create two owners directly. Repeat 50 times: clear connections, create both
  // requests, then call approveRequest for both with Promise.all.
  // Each round: one result is ok, connection.count() is 1, connectionRequest.count() is 0.
}, 30_000);
```

- [ ] **Step 2: Run it.** `npx vitest run tests/integration/approve-deny.test.ts -t "simultaneous crossing"`. Expected: FAIL with a deadlock or write-conflict error. If it passes, raise the rounds to 300 before continuing. If it still passes, note that in the commit message and keep the lock.

- [ ] **Step 3: Implement `lockPair`** using `tx.$executeRaw` with `SELECT pg_advisory_xact_lock(${userAId}::int, ${userBId}::int)`, ids from `pairOf`. Use `$executeRaw` because the function returns `void`. Call it first inside `sendRequest`'s transaction, and in `approveRequest` right after the request is found and before any delete.

- [ ] **Step 4: Verify.** Run the Step 2 command five times, then `npm test`. Expected: PASS each time.

- [ ] **Step 5: Commit** as `Lock the owner pair when connecting`.

---

### Task 4: Store photos in Postgres

**Files:**

- Create: `src/profiles/photo-store.ts`, a migration named `add_photo`
- Modify: `prisma/schema.prisma`, `src/profiles/photo.ts`, `src/routes/profile.ts`, `src/app.ts`, `src/config.ts` (remove `uploadDir`), `playwright.config.ts`, `.gitignore`, `.prettierignore`
- Test: `tests/integration/photo-store.test.ts`, `tests/integration/photo.test.ts`, `tests/integration/profile-view.test.ts`

**Interfaces — produces:**

```ts
export interface PhotoStore {
  save(filename: string, bytes: Buffer): Promise<void>; // rejects if the name exists
  read(filename: string): Promise<Buffer | null>;
  remove(filename: string): Promise<void>;              // no error if missing
}
export class PostgresPhotoStore implements PhotoStore { constructor(prisma: PrismaClient) }

createApp({ prisma, photos }: { prisma: PrismaClient; photos?: PhotoStore }) // default PostgresPhotoStore
savePhoto(prisma: PrismaClient, photos: PhotoStore, userId: number, bytes: Buffer)
```

- [ ] **Step 1: Write the failing tests.**

```ts
// photo-store.test.ts
it('returns exactly the bytes saved'); // includes 0x00 and 0xff
it('returns null for an unknown photo');
it('refuses to overwrite a photo');
it('removes a photo, and ignores a missing one');

// photo.test.ts: replace uploadDir checks with prisma.photo queries, keeping every case, and add
it('keeps the old photo when saving the new one fails'); // store whose save rejects -> 500, photoFilename unchanged
it('answers a repeat request with 304'); // If-None-Match with the served ETag
it('keeps photos when the app restarts'); // a second createApp serves the same bytes
```

- [ ] **Step 2: Run them.** `npx vitest run tests/integration/photo-store.test.ts tests/integration/photo.test.ts`. Expected: FAIL.

- [ ] **Step 3: Add the model and migration.** `Photo` has `filename String @id`, `bytes Bytes`, `createdAt DateTime @default(now())`. Run `npm run db:migrate:new -- --name add_photo`, `npm run db:migrate`, `npm run db:generate`. Check that the new SQL only creates `Photo` and leaves the `COLLATE "C"` columns alone.

- [ ] **Step 4: Implement.** `savePhoto` keeps its order: save new, repoint the user, remove old, and remove the new photo if repointing fails. `GET /photos/:name` keeps the filename pattern check, content types and `Cache-Control: private, max-age=86400`, and sends the buffer with `res.send`. Remove `UPLOAD_DIR` and the upload folders from code and ignore files.

- [ ] **Step 5: Verify.** `npm test && npm run e2e -- e2e/photo.spec.ts`. Expected: PASS. `git grep -in 'uploadDir\|UPLOAD_DIR' -- src tests playwright.config.ts` prints nothing.

- [ ] **Step 6: Commit** as `Store profile photos in Postgres`.

---

### Task 5: Run correctly behind Render's proxy

**Files:**

- Modify: `src/app.ts`, `src/server.ts`
- Test: `tests/integration/production.test.ts`, `tests/integration/shutdown.test.ts`

- [ ] **Step 1: Write the failing tests.** Production tests stub `NODE_ENV=production`, `SESSION_SECRET` and `OPEN_SIGNUP=true` before calling `createApp`.

```ts
// production.test.ts
it('sends a secure session cookie when the proxy reports HTTPS');
// GET /sign-in with X-Forwarded-Proto: https -> set-cookie matches /lc\.sid=.*Secure/i
it('signs in through the proxy'); // full sign-in with that header -> 303, then / shows 'Signed in as'
it('ignores the header outside production'); // app.get('trust proxy') is false

// shutdown.test.ts: spawn `node --import tsx src/server.ts` on a free port and wait for /health
it('exits cleanly on SIGTERM'); // exit code 0 within 5 seconds
```

- [ ] **Step 2: Run them.** `npx vitest run tests/integration/production.test.ts tests/integration/shutdown.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Set `trust proxy` to `1` only when `isProduction()`. On the first `SIGTERM` or `SIGINT`, `server.ts` closes the server, disconnects Prisma and exits 0; an unreferenced 10-second timer exits 1 if that stalls.

- [ ] **Step 4: Verify** with the Step 2 command, then `npm test`. Expected: PASS.

- [ ] **Step 5: Commit** as `Trust the hosting proxy and shut down cleanly`.

---

### Task 6: Require an invite code to sign up

**Files:**

- Create: `src/accounts/invite.ts`
- Modify: `src/config.ts`, `src/app.ts`, `src/routes/register.ts`, `views/register.ejs`
- Test: `tests/integration/invite.test.ts`, `tests/unit/config.test.ts`

**Interfaces — produces:**

- `inviteCode(): string | null` in `config.ts` — trimmed `INVITE_CODE`, null when empty; in production throws if it is null and `OPEN_SIGNUP` is not exactly `true`
- `inviteCodeError(expected: string | null, given: string): string | null` in `invite.ts`
- `createApp` accepts `inviteCode?: string | null`, defaulting to the config value; `registerRoutes(prisma, inviteCode)`

- [ ] **Step 1: Write the failing tests.** The app is created with `inviteCode: 'purr-2027'`.

```ts
// invite.test.ts
it('shows the field only when a code is set'); // name="inviteCode"
it('creates an account with the right code'); // 201
it('ignores spaces around the code'); // ' purr-2027 ' -> 201
it('explains a missing code'); // 400, 'Enter the invite code you were given.', no user
it('explains a wrong code'); // 400, 'That invite code is not right. Check it and try again.', no user
it('does not reveal existing emails without the code');
// wrong code + registered email -> body lacks 'An account with this email already exists.'
it('keeps the code when another field is wrong'); // weak password -> 400, value="purr-2027"

// config.test.ts
it('refuses to start in production with neither setting');
// throws 'Set INVITE_CODE, or OPEN_SIGNUP=true to let anyone sign up.'
it('still requires the code when both are set'); // inviteCode() returns the code
```

- [ ] **Step 2: Run them.** `npx vitest run tests/integration/invite.test.ts tests/unit/config.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Compare SHA-256 digests with `timingSafeEqual`; matching is case-sensitive. The route checks the code before calling `registerOwner` and, on failure, shows only the invite error. The field is labelled `Invite code` and follows the existing markup for errors and `aria` attributes.

- [ ] **Step 4: Verify.** `npm test && npm run e2e -- e2e/registration.spec.ts`. Expected: PASS.

- [ ] **Step 5: Commit** as `Require an invite code to sign up`.

---

### Task 7: Add the password reset command

**Files:**

- Create: `src/accounts/password-reset.ts`, `scripts/password-reset.ts`, a migration named `add_session_user`
- Modify: `prisma/schema.prisma`, `src/auth/session-store.ts`, `package.json` (`"password:reset": "tsx scripts/password-reset.ts"`)
- Test: `tests/integration/password-reset.test.ts`

**Interfaces — produces:** `resetPassword(prisma: PrismaClient, input: { email: string; password: string }): Promise<{ ok: true; email: string } | { ok: false; errors: string[] }>`

- [ ] **Step 1: Write the failing tests.**

```ts
it('changes the password'); // old one fails to sign in, new one works
it('signs that owner out everywhere, and nobody else'); // two Tom agents and one Mia agent
it('finds the account whatever the email case');
it('applies the password rule'); // 'weak' -> passwordErrors('weak'), hash unchanged
it('reports an unknown email'); // 'No account uses nobody@example.com.'
it('works from the command line'); // NEW_PASSWORD; prints 'Password reset for tom@example.com.'
it('exits 1 and explains when NEW_PASSWORD is missing'); // stderr has 'Enter a password.'
```

- [ ] **Step 2: Run them.** `npx vitest run tests/integration/password-reset.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** `Session` gains `userId Int?` with an index and no relation; the store writes `sess.userId ?? null` on every `set`. `resetPassword` updates the hash and deletes that user's sessions in one transaction. The script mirrors `scripts/admin-create.ts`, but takes the password only from `NEW_PASSWORD`.

- [ ] **Step 4: Verify** with `npm test`. Expected: PASS.

- [ ] **Step 5: Commit** as `Add a password reset command`.

---

### Task 8: Package and check the container

**Files:**

- Create: `Dockerfile`, `.dockerignore`, `scripts/smoke-container.sh`, `.github/workflows/ci.yml`, `render.yaml`
- Modify: `package.json` (move `tsx` and `prisma` to `dependencies`)

- [ ] **Step 1: Write the smoke test.** `scripts/smoke-container.sh <image>` creates its own Docker network and `postgres:18` container, and removes both on exit. It runs the image with production settings and `INVITE_CODE=smoke`, then requires all of these:
  - `/health` returns 200 within 60 seconds.
  - `/register` with `X-Forwarded-Proto: https` contains `name="inviteCode"` and sets a `Secure` cookie.
  - The process does not run as root (`id -u` is not 0).
  - `docker stop` ends with exit code 0.
  - The same image without `INVITE_CODE` exits non-zero.

- [ ] **Step 2: Run it.** `bash scripts/smoke-container.sh linkedcat:local`. Expected: FAIL, no such image.

- [ ] **Step 3: Write the `Dockerfile`.** Base `node:24-slim` with `openssl` and `ca-certificates`. Copy the package files, `prisma/`, `prisma.config.ts` and `src/config.ts` before `npm ci --omit=dev`, because its postinstall generates the client. Then copy `src/` without overwriting the generated client, `views/` and `scripts/`. Set `NODE_ENV=production` after the install, since `prisma.config.ts` needs a database URL in production. Run as `node`. Start with:

```dockerfile
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node --import tsx src/server.ts"]
```

`exec` lets the server receive `SIGTERM`. `.dockerignore` excludes `.env*`, `.git`, `node_modules`, `src/generated`, `*.db*`, `tests`, `e2e`, `docs` and test output.

- [ ] **Step 4: Verify.** `docker build -t linkedcat:local . && bash scripts/smoke-container.sh linkedcat:local`. Expected: every check passes.

- [ ] **Step 5: Add CI.** `ci.yml` runs on pull requests and pushes to `main`, with `permissions: contents: read`. Job `test` uses a `postgres:18` service with the `linkedcat` user and password, Node 24, then `npm ci`, lint, typecheck, `npm test`, Playwright's Chromium with `--with-deps`, and `npm run e2e`. Job `image` builds the image and runs the smoke test. Use `actions/checkout@v5` and `actions/setup-node@v5`.

- [ ] **Step 6: Add `render.yaml`:**

```yaml
services:
  - type: web
    name: linkedcat
    runtime: docker
    plan: free
    region: oregon
    branch: main
    healthCheckPath: /health
    autoDeployTrigger: checksPass
    envVars:
      - key: SESSION_SECRET
        generateValue: true
      - key: DATABASE_URL
        sync: false
      - key: DIRECT_DATABASE_URL
        sync: false
      - key: INVITE_CODE
        sync: false
```

- [ ] **Step 7: Commit** as `Package for Render and check in CI`.

---

### Task 9: Update the documentation

**Files:** Modify `README.md`, `CLAUDE.md`, `plan.md`

- [ ] **Step 1: README.** Replace the SQLite and `UPLOAD_DIR` text, add `docker compose up -d --wait` to setup, document every setting and `password:reset`, and add a **Hosting** section with the steps in Task 10, a `pg_dump` example and the spec's limits.
- [ ] **Step 2: `CLAUDE.md`.** Update the summary, commands, database and test notes. Add that `createApp` takes `photos` and `inviteCode`, that approvals use `lockPair`, and that migrations must work with the previous release still running.
- [ ] **Step 3: `plan.md`.** Leave N1–N9 as written, except for "superseded" pointers on N8 and N5. Add N10 (Render and Neon hosting, photos in Postgres), N11 (invite code for the beta) and N12 (password reset by command only), dated 2026-12-24.
- [ ] **Step 4: Give the user this text for `.env.example`**, and say why it was not edited:

```sh
DATABASE_URL="postgresql://linkedcat:linkedcat@localhost:5432/linkedcat_dev"
# Direct (not pooled) address for migrations. Defaults to DATABASE_URL.
DIRECT_DATABASE_URL=""
PORT=3000
# Required when NODE_ENV=production.
SESSION_SECRET=""
# Production needs INVITE_CODE, or OPEN_SIGNUP=true to let anyone sign up.
INVITE_CODE=""
OPEN_SIGNUP=""
```

- [ ] **Step 5: Final check from a fresh clone.** Follow the README to a running app, then run `npm run lint && npm run typecheck && npm test && npm run e2e`. Expected: all pass.
- [ ] **Step 6: Commit** as `Document hosting and the Postgres setup`.

---

### Task 10: Go live (with the user)

Secrets stay with the user: they enter them in dashboards and their own terminal, not in chat.

- [ ] **Step 1:** With the user's go-ahead, push `beta-hosting` and open a pull request. Expected: both CI jobs pass.
- [ ] **Step 2 (user):** Create a Neon project: Postgres 18, AWS `us-west-2`. Copy the pooled and direct addresses.
- [ ] **Step 3 (user):** Merge the pull request, then create a Render Blueprint from the repository. Enter the pooled address as `DATABASE_URL`, the direct one as `DIRECT_DATABASE_URL`, and an invite code. Expected: the deploy goes live and `/health` responds.
- [ ] **Step 4 (user):** In a terminal with both variables set to the direct address, run `npm run db:seed`, then `admin:create`. Close that terminal afterwards.
- [ ] **Step 5: Check the live site.** Sign-up without the code is refused. With it, sign up, sign in, upload a photo and post an update. Redeploy from the Render dashboard; the session, photo and post are all still there.
- [ ] **Step 6:** Send testers the URL and code, noting that the first visit after a quiet spell takes about a minute.
