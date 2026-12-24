# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

LinkedCat is a server-rendered web app where cat owners connect, post updates and browse listings: Express 5, EJS, Prisma 7 on SQLite, and TypeScript run directly with `tsx` (there is no build step). It needs Node 22+ and runs locally only.

## Commands

```sh
npm ci                             # also generates the Prisma client via postinstall
npm run db:setup                   # migrate and seed dev.db
npm run dev                        # http://localhost:3000, restarts on changes
ADMIN_PASSWORD='...' npm run admin:create -- --email you@example.com --name "Your Name"

npm run lint                       # ESLint and Prettier check; `npm run format` fixes formatting
npm run typecheck
npm test                           # all Vitest unit and integration tests
npx vitest run tests/integration/feed.test.ts    # one file
npx vitest run -t "A23"                          # by test name
npx playwright install chromium    # once, before the first e2e run
npm run e2e                        # all Playwright tests
npm run e2e -- e2e/feed.spec.ts                  # one spec
```

Changing the schema: edit `prisma/schema.prisma`, then run `npm run db:migrate:new -- --name <name>` (writes the migration without applying it), `npm run db:migrate` and `npm run db:generate`. The generated client in `src/generated/` is not committed.

Nothing loads `.env` files. Settings come from the real environment, with defaults in `src/config.ts`; `.env.example` only lists them.

## Architecture

**Layers.** `src/routes/*` parses requests and renders `views/*.ejs`. The domain folders (`accounts`, `connections`, `updates`, `listings`, `moderation`, `profiles`) hold the rules and queries as plain functions that take `prisma` as their first argument. Expected failures are returned as `{ ok: false, reason | error | errors }`, not thrown; routes turn them into 400, 403 or 404 pages. `createApp({ prisma, uploadDir })` receives its dependencies, so tests can build the app without a server.

**Middleware order in `src/app.ts` matters.**

- The photo form is multipart, so it is parsed before the CSRF check, which reads `_csrf` from the body. Any new multipart form needs the same treatment.
- Routers mounted after `requireSignIn` are private. Only `/health`, sign-up and sign-in/out are public.
- `/admin/*` is guarded by `requireAdmin` inside `adminRoutes`.

**Request conventions.** Every POST form includes `partials/csrf`. Successful POSTs redirect with 303, usually after setting `req.session.flash`, which `partials/head` shows once. Validation failures re-render the form with status 400 and the submitted values. Read route ids with `parseId` and page numbers with `pageNumber` from `src/routes/params.ts`. The signed-in user is `res.locals.currentUser`.

**Rules that span several files**

- **Moderation:** creating or editing an update or listing runs `checkSpam` (`src/moderation/spam.ts`), which sets `status` to `published` or `pending`. Admin edits of someone else's listing skip the check and keep the status. Any new query that shows updates or listings to other users must filter on `STATUS_PUBLISHED`; authors still see their own pending items, and admins can open pending listings.
- **Connections:** a `Connection` is one row per pair with the lower user id first, so always go through `pairOf` or the helpers in `src/connections/connections.ts`. `ConnectionRequest` rows exist only while pending: approving, denying or cancelling deletes them. Approving also deletes a request in the other direction.
- **Categories:** two levels only. Filtering by a parent includes its subcategories, and only empty categories can be deleted.

## Tests

- Vitest files share one `test.db`, rebuilt from migrations at the start of each run, so files run one at a time (`fileParallelism: false`). Don't run two Vitest processes at once.
- Integration tests call `resetDatabase(prisma)` in `beforeEach`. That also empties the categories, so listing tests call `seedCategories` afterwards.
- POST through `submitForm` (`tests/helpers/http.ts`), which loads the page first to get its CSRF token.
- Time-dependent code takes an injectable `now` (see `SpamOptions`).
- Playwright starts its own server on port 3100 (`E2E_PORT` changes it) with a fresh `e2e.db`. The database is not reset between tests, so create unique users with `newOwner` from `e2e/support/owners.ts`.

## Project documents

Codes in comments, test names and commits refer to these files:

- `spec.md`: requirements (R), decisions (D) and acceptance scenarios A1–A6.
- `plan.md`: acceptance checks A7–A27, later decisions (N) and tasks (T).
- `progress.json`: status and evidence for each task. A task is `complete` only once all its checks pass and the evidence is recorded.
- `docs/acceptance-review.md`: the final acceptance run and which tests cover each failure case.

Checkout, appointment booking and private messaging are non-goals (D9). Password reset, email verification and account deletion are out of scope for version 1 (N5).
