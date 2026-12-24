# LinkedCat implementation plan

**Specification:** `spec.md` Revision 2, approved 2026-12-23. Revision 2 is
Draft 1 plus decisions D1 to D13. Section 1 repeats those decisions for easy
reference. If the two ever differ, `spec.md` wins.

**Status:** Plan for review. No application code has been written.
**Progress tracking:** `progress.json`, with one entry per task (see section 7).

LinkedCat is built from scratch. Nothing here reuses or depends on the
`prototype` branch.

---

## 1. Approved requirements

### From Draft 1

- **R1:** Find another owner's profile and request a connection. The recipient approves or denies it. Only approval creates a mutual connection. Either owner can disconnect. Requests and connections persist across sign-out and sign-in.
- **R2:** Publish a text update. Connected owners see it in their feed.
- **R3:** Browse and filter listings by category, and open a listing's details.
- **A1 to A6:** As written in `spec.md`.

### Decisions of 2026-12-23

| ID  | Decision |
|-----|----------|
| D1  | Updates are text-only, 1 to 2,000 characters after trimming. Updates that are whitespace-only or over the limit are rejected with an explanation, and no post is created. Owners can edit and delete their own updates. |
| D2  | Registration takes email, password and display name. Sign-in uses email and password. |
| D3  | A profile has an owner name, one or more cat names (multiple cats allowed), an optional photo (uploaded JPEG/PNG/WebP, 5 MB or less) and a location. Location is US only: a state picked from a list and a city typed as free text. |
| D4  | Owners find each other by searching (owner name, cat name, city, state), by browsing a directory (state, then city), or from the poster shown on a listing. |
| D5  | Any owner can post listings and edit or delete their own. Admins can edit or delete any listing. Listing fields: name, category and description are required. Location (state + city) and URL are optional. |
| D6  | The top-level categories are Pet services, Pet products and Pet questions, seeded with subcategories (section 6). Admins can add categories and subcategories. Filtering by a parent category also matches listings in its subcategories. |
| D7  | Updates and listings go through a local, rule-based spam check: too many links, banned terms, repeated text, posting too often. Likely spam is held for moderation. Held content is hidden from everyone except its author and admins, and the author sees "pending review". An admin approves it, which publishes it, or rejects it, which deletes it. |
| D8  | The first admin is created with a command-line seed command. Admins can promote other owners to admin. |
| D9  | Non-goals: no checkout, no appointment booking, no private messaging. |
| D10 | The feed holds the owner's own updates plus their connections' updates, strictly newest first. A new connection's older updates appear in the feed. After a disconnect, the former connection's updates disappear. |
| D11 | A requester can cancel a pending request. An owner can request again after a denial or a disconnect. Requests to yourself are blocked. A denied requester sees "not connected". Owners who are already connected can't send each other a request. If A→B and B→A are both pending and either one is approved, the other is revoked. |
| D12 | The app is web-only. |
| D13 | Failure cases covered: whitespace-only or over-limit update; request to an owner who doesn't exist; duplicate request; request to yourself; request to someone you're already connected to; failed sign-in; duplicate email at sign-up; listing missing a required field; bad photo upload; editing or deleting content you don't own; non-admin attempting an admin action; no results in listings, search or directory. |

### Added acceptance checks (A7 to A27)

These extend the spec's A1 to A6 for requirements that have no spec scenario.

| ID  | Covers | Check |
|-----|--------|-------|
| A7  | D2, D13 | Register with email, password and display name. A duplicate email, an invalid email, a missing field or a password that breaks the rule is rejected with an explanation, and no account is created. |
| A8  | D2, D13 | Sign in with correct credentials. A wrong password or unknown email gets the same generic error. Signing out ends the session. Protected pages redirect signed-out visitors to sign-in. |
| A9  | D8, D13 | The seed command creates an admin. That admin promotes an owner to admin. A non-admin gets "forbidden" on every admin page and action, and nothing changes. |
| A10 | D3 | An owner sets owner name, adds and removes several cats, and sets state and city. The values persist after signing out and back in. |
| A11 | D3, D13 | A valid JPEG, PNG or WebP of 5 MB or less shows on the profile. A wrong type (checked by content, not file extension) or a file over 5 MB is rejected with an explanation, and the previous photo stays. |
| A12 | D4, D13 | Searching by owner name, cat name, city and state each returns the matching profiles. A search with no match shows a clear no-results message. |
| A13 | D4 | The directory lists states that have owners, then cities in a state, then owners in a city. Each owner links to their profile. |
| A14 | D11, D13 | Requests to yourself, duplicate pending requests, requests to an owner you're already connected to, and requests to an owner who doesn't exist are each refused with an explanation, and no request record is created. |
| A15 | D11 | A→B and B→A are both pending. B approves A's request. One mutual connection exists, and the B→A request no longer appears as pending to either owner. |
| A16 | D11 | The requester cancels a pending request. The recipient no longer sees it, and no connection exists. The same owner can request again after a cancel, a denial or a disconnect. A denied requester sees "not connected". |
| A17 | D7 | Unit tests for the spam checker: every spam sample in the fixture set is flagged, and every normal sample passes. The rate rule uses an injectable clock. |
| A18 | D1, D13 | A 2,000-character update is accepted. A 2,001-character update is rejected with an explanation, and no post is created. |
| A19 | D1, D13 | An owner edits and deletes their own update, and edits are validated the same way as new updates. Editing or deleting someone else's update is forbidden. A deleted update is gone from every feed. |
| A20 | D10, D7 | The feed is newest first and includes the owner's own updates. Approving a request shows the new connection's older updates. After a disconnect, those updates disappear. Updates from owners who aren't connected, whose request is pending, or who were denied never appear. Held updates appear only to their author (marked "pending review") and to admins. |
| A21 | D6 | After a fresh setup, the three top-level categories and their seeded subcategories exist. |
| A22 | D6, D13, N7 | An admin adds a category and a subcategory, and both appear in the listing form and the filter. An admin renames and deletes a category (following N9). A non-admin can't add, rename or delete categories. |
| A23 | D5, D13 | Creating a listing requires name, category and description, and each missing field gets its own explanation. Location and URL are optional. A URL that isn't http or https is rejected. |
| A24 | D5, D13 | An owner edits and deletes their own listing. Editing or deleting someone else's listing is forbidden. An admin can edit and delete any listing. |
| A25 | D4, R3 | Listing details show name, category, description, and location and URL when present, plus the poster's display name linking to their profile. |
| A26 | D7 | A held update or listing shows "pending review" to its author, is invisible to other owners, and appears in the admin moderation queue. Approving it makes it visible. Rejecting it deletes it. |
| A27 | D6, R3 | Filtering by a parent category also returns listings in its subcategories. Filtering by a subcategory returns only that subcategory's listings. |

---

## 2. Implementation choices (proposed; approving this plan approves them)

- **Runtime:** Node.js 22 LTS with TypeScript (strict mode).
- **Web:** Express 5 with server-rendered EJS templates and minimal client-side JavaScript. Web-only (D12).
- **Data:** SQLite through Prisma ORM, with migrations and a seed script. A test-only database is reset between test runs.
- **Auth:** Password hashing with argon2. Sessions use cookies (`express-session` with a session store in SQLite), so state survives sign-out and sign-in. CSRF tokens protect every form that changes data. `helmet` sets security headers.
- **Uploads:** `multer` stores photos on local disk under `uploads/`. The image type is checked from the file's bytes, and the 5 MB limit is enforced at the parser.
- **Spam check:** A pure TypeScript module with configurable rules and thresholds, and an injectable clock.
- **Tests:** Vitest for unit tests, Vitest + supertest for HTTP and integration tests, and Playwright for browser end-to-end tests of the acceptance checks.
- **Quality gates:** `npm run lint` (ESLint + Prettier), `npm run typecheck`, `npm test` and `npm run e2e`.
- **Lists:** Feeds, search, directory and listings show 20 items per page.
- **Pending connections:** One active pending request per ordered pair is enforced in the database. Accepted connections are stored as one row per unordered pair (lower id, higher id) with a uniqueness constraint. Approval runs in a transaction that also revokes the reverse request.

---

## 3. Decisions still needed

Each item shows a proposed default and the first task it blocks. **None of
them blocks T01 or T02.**

| ID  | Question | Proposed default | Blocks |
|-----|----------|------------------|--------|
| N1  | Can signed-out visitors see anything besides sign-up and sign-in? | **Decided 2026-12-23:** no. Every other page requires sign-in. | T04 |
| N2  | Are "display name" (registration) and "owner name" (profile) the same field? | **Decided 2026-12-23:** same field. It's set at sign-up and editable on the profile. | T03 |
| N3  | Which profile fields are required? | **Decided 2026-12-23:** owner name only. Cats and location are optional. Owners with no location don't appear in the directory but can still be found by search. | T06 |
| N4  | What is the password rule? | **Decided 2026-12-23:** at least 8 characters, including at least one number and at least one uppercase letter. | T03 |
| N5  | Are password reset, email verification and account deletion in v1? | **Decided 2026-12-23:** no, all out of scope. Password reset by command was added later (N12). | T03 |
| N6  | Does editing an update or listing re-run the spam check? | **Decided 2026-12-23:** yes for owners. Admin edits skip it. | T17 |
| N7  | Can admins rename or delete categories, or only add them? | **Decided 2026-12-23:** admins can add, edit (rename) and delete categories and subcategories. | T20 |
| N8  | Is there a deployment target, or does the app run locally only? | **Decided 2026-12-23:** local only for v1. Hosting is out of scope. Superseded by N10. | T26 |
| N9  | When an admin deletes a category, what happens to its subcategories and its listings? | **Decided 2026-12-23:** admins can delete only empty categories (no subcategories and no listings); deleting a non-empty one is refused with an explanation. | T20 |
| N10 | Where is the app hosted for the beta? | **Decided 2026-12-24:** a Docker container on Render's free plan, with Neon Postgres replacing SQLite everywhere. Photos are stored in Postgres behind an interface. See `docs/superpowers/specs/2026-12-24-beta-hosting-design.md`. | - |
| N11 | Who can sign up during the beta? | **Decided 2026-12-24:** anyone with the shared invite code. | - |
| N12 | How does an owner recover a forgotten password? | **Decided 2026-12-24:** the site's operator resets it with a command, which also signs the owner out everywhere. | - |
| N13 | What happens to photos now that they appear beside every name? | **Decided 2026-12-24:** uploads are turned upright and shrunk to 512 pixels, which keeps the site inside Neon's transfer limit. This also removes hidden details such as where a photo was taken. | - |

---

## 4. Risks and assumptions

**Risks**

- **Spam-check false positives** would frustrate owners, and false negatives would let spam through. *Mitigation:* conservative thresholds, a fixture set of spam and normal samples (A17), and the admin queue as a backstop.
- **Crossing requests** (A15) can race. *Mitigation:* database uniqueness constraints plus a transactional approve-and-revoke, covered by an integration test that sends both requests.
- **Upload abuse:** spoofed file types or oversized files. *Mitigation:* type checked from file bytes, a size limit enforced at the parser, random filenames, and photos served from a non-executable path.
- **Session and CSRF mistakes** could let one owner act as another. *Mitigation:* CSRF tokens on every form that changes data, and an ownership check on every edit and delete (A19, A24).
- **Unreliable end-to-end tests:** each Playwright test starts from a reset database and seeded fixtures.
- **SQLite** is fine for a local v1 but not for scaling up (see N8).

**Assumptions**

- US only, English only. Times are stored in UTC.
- No notifications of any kind (email or in-app). Status shows on the relevant pages only.
- The subcategories in section 6 are my proposal. Review them along with this plan.

---

## 5. Tasks, in dependency order

Each task's evidence goes in its `progress.json` entry. "Test evidence" means
the command run plus a passing excerpt naming the tests.

### Foundation

**T01: Project scaffold and quality gates**
- **Requirements:** D12. **Prerequisites:** none.
- **Scope:** Repo layout, TypeScript, ESLint/Prettier, Vitest, Playwright, npm scripts, an Express app serving a single health route, and a README with setup steps. *Not in scope:* features, database.
- **Checks:** T01.1: a fresh clone followed by `npm ci` passes lint, typecheck, `npm test` (one unit test) and `npm run e2e` (one test that loads the health page).
- **Evidence:** The command output for all four gates.

**T02: Database, migrations, seed and test reset**
- **Requirements:** R1 (persistence), D12. **Prerequisites:** T01.
- **Scope:** Prisma + SQLite setup, an empty first migration, the `db:seed` script skeleton, and a test helper that resets the database. *Not in scope:* feature tables (each feature adds its own migration).
- **Checks:** T02.1: `db:migrate` and `db:seed` run cleanly on an empty folder, and the reset helper leaves the database empty between two tests.
- **Evidence:** Command output and test evidence.

### Accounts and admin

**T03: Registration**
- **Requirements:** D2, D13 (N2, N4, N5). **Prerequisites:** T02.
- **Scope:** The user table and a sign-up form with email, password and display name. Validation, a unique email, password hashing. *Not in scope:* email verification, password reset.
- **Checks:** A7.
- **Evidence:** Test evidence; the database shows a hashed password and no row for rejected sign-ups.

**T04: Sign-in, sign-out and session guard**
- **Requirements:** D2, D13, R1 (persistence) (N1). **Prerequisites:** T03.
- **Scope:** Sign-in and sign-out, the session store, CSRF protection, and a guard that requires sign-in.
- **Checks:** A8.
- **Evidence:** Test evidence plus a Playwright run.

**T05: Admin role, bootstrap command and promotion**
- **Requirements:** D8, D13. **Prerequisites:** T04.
- **Scope:** A role field, the `admin:create` command, an admin-only guard, and an admin page for promoting owners. *Not in scope:* demoting admins, other admin tools (those arrive in T20, T22 and T25).
- **Checks:** A9.
- **Evidence:** Command output and test evidence.

### Profiles and finding owners

**T06: Owner profile (name, cats, location)**
- **Requirements:** D3, R1 (N3). **Prerequisites:** T04.
- **Scope:** Profile edit form, a cats list (add and remove), and location as state (US list) plus city. *Not in scope:* the photo (T07).
- **Checks:** A10.
- **Evidence:** Test evidence; Playwright shows the values persisting after sign-out and sign-in.

**T07: Profile photo upload**
- **Requirements:** D3, D13. **Prerequisites:** T06.
- **Scope:** Upload, replace and display the photo, with type and size validation. *Not in scope:* cropping, resizing, cat photos.
- **Checks:** A11.
- **Evidence:** Tests using valid, wrong-type and oversized fixture files.

**T08: Profile view page**
- **Requirements:** R1, D3. **Prerequisites:** T06.
- **Scope:** A read-only page for another owner's profile (name, cats, photo, location), with a placeholder area for the connection controls built in T11 to T13. A missing profile returns "not found".
- **Checks:** T08.1: owner B's page shows B's fields to owner A. An unknown id returns "not found".
- **Evidence:** Test evidence.

**T09: Owner search**
- **Requirements:** R1, D4, D13. **Prerequisites:** T08.
- **Scope:** Search by owner name, cat name, city and state; case-insensitive partial matching; paginated results; a no-results message.
- **Checks:** A12.
- **Evidence:** Test evidence.

**T10: Directory by state and city**
- **Requirements:** R1, D4. **Prerequisites:** T08.
- **Scope:** Pages for states, then cities in a state, then owners in a city. Only places that have owners are listed.
- **Checks:** A13.
- **Evidence:** Test evidence.

### Connections (R1)

**T11: Send a connection request**
- **Requirements:** R1, D11, D13. **Prerequisites:** T08.
- **Scope:** The request table and a "Request connection" button on the profile. The pending state shows to both owners. Covers all D13 refusals for requests. *Not in scope:* approving, denying, cancelling.
- **Checks:** The A1 pending step (a pending request creates no connection) and A14.
- **Evidence:** Test evidence and a database query showing no connection row while the request is pending.

**T12: Approve or deny, and revoking crossing requests**
- **Requirements:** R1, D11. **Prerequisites:** T11.
- **Scope:** An incoming-requests page with approve and deny. Approval creates one mutual connection and revokes any reverse request, in one transaction. Denial creates no connection, and the requester sees "not connected".
- **Checks:** The A1 approval step, the A6 denial step (before sign-out) and A15.
- **Evidence:** Test evidence, including a test of crossing requests sent close together.

**T13: Cancel, disconnect and re-request**
- **Requirements:** R1, D11. **Prerequisites:** T12.
- **Scope:** Cancelling an outgoing pending request, and disconnecting from either side. Re-requesting is allowed after a cancel, a denial or a disconnect.
- **Checks:** The A1 disconnect step and A16.
- **Evidence:** Test evidence.

**T14: Connections page and full R1 scenarios**
- **Requirements:** R1. **Prerequisites:** T13.
- **Scope:** A "My connections" page and a combined requests page (incoming and outgoing). End-to-end tests of the full A1 and A6 scenarios, including sign-out and sign-in.
- **Checks:** A1 and A6, each run end to end.
- **Evidence:** A Playwright report or trace for A1 and A6.

### Moderation core

**T15: Spam checker module**
- **Requirements:** D7. **Prerequisites:** T01. This task can run in parallel with T03 to T14.
- **Scope:** A pure function that returns `{ likelySpam, reasons[] }` using the rules for links, banned terms, repeated text and posting too often. Thresholds live in config. The clock is injectable. *Not in scope:* outside spam services, wiring it into features.
- **Checks:** A17.
- **Evidence:** Unit test output and the fixture set.

### Updates and feed (R2)

**T16: Publish an update and see your own feed**
- **Requirements:** R2, D1, D7, D13. **Prerequisites:** T04, T15.
- **Scope:** The update table with a status (published or pending). The compose form validates input and runs the spam check. The feed page starts out showing only the owner's own updates, newest first, with held updates marked "pending review".
- **Checks:** A4 and A18.
- **Evidence:** Test evidence; the database shows no row for rejected updates.

**T17: Edit and delete your own updates**
- **Requirements:** D1, D13 (N6). **Prerequisites:** T16.
- **Scope:** Edit and delete for the author only. Edits get the same validation and spam check as new updates.
- **Checks:** A19 (the "gone from every feed" part is checked again in T18).
- **Evidence:** Test evidence.

**T18: Feed with connections**
- **Requirements:** R2, D10, D7. **Prerequisites:** T14, T17.
- **Scope:** The feed adds published updates from current connections, newest first and paginated.
- **Checks:** A2 and A20, and A19's feed part re-run.
- **Evidence:** A Playwright report for A2, plus test evidence for A20.

### Listings (R3)

**T19: Category model and seed data**
- **Requirements:** R3, D6. **Prerequisites:** T02.
- **Scope:** A category table with a parent link (two levels), and a seed of the three top-level categories plus the section 6 subcategories.
- **Checks:** A21.
- **Evidence:** Seed output and test evidence.

**T20: Admin category management**
- **Requirements:** D6, D13 (N7). **Prerequisites:** T05, T19.
- **Scope:** Admin pages to add, rename and delete top-level categories and subcategories (N7), with deletion following N9.
- **Checks:** A22 (the filter part is re-run in T23).
- **Evidence:** Test evidence.

**T21: Create a listing**
- **Requirements:** R3, D5, D7, D13. **Prerequisites:** T04, T15, T19.
- **Scope:** The listing table and a create form (name, category, description, optional state, city and URL). Validation, the spam check, and pending or published status.
- **Checks:** A23.
- **Evidence:** Test evidence.

**T22: Edit and delete listings (owner and admin)**
- **Requirements:** D5, D13 (N6). **Prerequisites:** T05, T21.
- **Scope:** Owners edit and delete their own listings. Admins edit and delete any listing.
- **Checks:** A24.
- **Evidence:** Test evidence.

**T23: Browse and filter listings**
- **Requirements:** R3, D6, D13. **Prerequisites:** T21.
- **Scope:** A paginated list of published listings, a category filter (including subcategories), a no-results message with a "Clear filter" control, and a result summary (name, category, location).
- **Checks:** The A3 filter part, A5, A27, and A22's filter part re-run.
- **Evidence:** A Playwright report for A3 and A5, plus test evidence.

**T24: Listing details page**
- **Requirements:** R3, D4. **Prerequisites:** T23, T08.
- **Scope:** A details page with every field and a poster link to their profile. A missing or held listing returns "not found" to anyone except its author and admins.
- **Checks:** A3 (details) and A25.
- **Evidence:** A Playwright report for A3 end to end.

### Moderation queue

**T25: Admin moderation queue**
- **Requirements:** D7. **Prerequisites:** T05, T16, T21.
- **Scope:** An admin page listing held updates and listings with the checker's reasons, plus approve (publish) and reject (delete) actions.
- **Checks:** A26.
- **Evidence:** Test evidence plus a Playwright run.

### Wrap-up

**T26: Full acceptance run and scope review**
- **Requirements:** All (N8). **Prerequisites:** T01 to T25.
- **Scope:** Run every check from a fresh clone and an empty database. Walk through the D13 failure list and confirm each case has a test. Confirm nothing from the D9 non-goals or other out-of-scope features was built. Make the README accurate. *Not in scope:* new features.
- **Checks:** T26.1: all quality gates and A1 to A27 pass in one clean run. T26.2: each D13 case is mapped to at least one passing test. T26.3: the scope review finds no extra features.
- **Evidence:** The full run's output, the D13-to-test table, and scope review notes.

---

## 6. Proposed seed subcategories (for review)

- **Pet services:** Veterinary care; Grooming; Pet sitting & boarding; Training & behavior; Adoption & rescue
- **Pet products:** Food & treats; Toys & enrichment; Litter & hygiene; Furniture & scratchers; Health & supplements
- **Pet questions:** Health; Behavior; Nutrition; Adoption & new cats

---

## 7. Progress tracking

`progress.json` is a JSON array with one entry per task:
`{ "task", "requirements", "checks", "status", "evidence" }`.
Status moves through `not started` → `in progress` → `complete`. A task is
marked `complete` only once every check in its entry has passed and its
evidence has been recorded.

---

## 8. Project completion criteria

1. Every task in `progress.json` is `complete`, with evidence for each listed check.
2. In one run from a fresh clone and an empty database, lint, typecheck, `npm test` and `npm run e2e` all pass, covering A1 to A27 and the task-local checks.
3. Every D13 failure case is covered by a passing test (T26.2).
4. No feature outside D1 to D13 was built, and no D9 non-goal exists (T26.3).
5. N1 to N8 are all resolved, with each answer recorded in this plan.
6. Following the README's setup steps on a clean machine produces a running app with seeded categories and an admin account.

## 9. Recommended first task

**T01: Project scaffold and quality gates.** It has no prerequisites and isn't
blocked by any open decision. It also sets up the test tools every later
task's evidence depends on. N1, N2, N4 and N5 need answers before T03 and T04
start.
