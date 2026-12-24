# LinkedCat v1: acceptance review (T26)

Run on 2026-12-23 from a fresh `git clone` of branch `t26-acceptance-review`
(commit 55b7902) with no database files present. It checks the spec at
Revision 2 and the plan with decisions N1–N9.

## T26.1: one clean run

The README's setup steps came first, then all four gates in the same clone.

| Step                    | Result                                                                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                | 422 packages, 0 vulnerabilities                                                                                                                                                                                                                                                                   |
| `npm run db:setup`      | 10 migrations applied; "Seed complete: 3 top-level categories, 14 subcategories."                                                                                                                                                                                                                 |
| `npm run admin:create`  | "Created admin admin@example.test."                                                                                                                                                                                                                                                               |
| `npm start` (PORT=3300) | `/health` 200; signed-out `/` → 303 to `/sign-in?next=%2F`; the admin signs in (303 to `/`); `/admin/categories` lists Pet products, Pet questions, Pet services; `/admin/moderation` shows "Moderation (0)" and "Nothing is waiting for review."; `/listings` offers 17 categories in its filter |
| `npm run lint`          | ESLint clean; "All matched files use Prettier code style!"                                                                                                                                                                                                                                        |
| `npm run typecheck`     | 0 errors                                                                                                                                                                                                                                                                                          |
| `npm test`              | Test Files 30 passed (30), Tests 320 passed (320)                                                                                                                                                                                                                                                 |
| `npm run e2e`           | 33 passed                                                                                                                                                                                                                                                                                         |

Every check from A1 to A27 has at least one passing test. These run in the
browser: A1–A13, A15, A16, A18, A19, A22–A24, A26 and A27, with A25 inside "A3
end to end". The rest are integration or unit tests, as the plan specifies:
A14 (refused requests), A17 (spam checker), A20 (feed rules), A21 (seed),
plus the integration parts of the others.

## T26.2: D13 failure cases and their tests

All tests are in `tests/integration/` unless marked unit. "e2e" names a
Playwright test.

| D13 case                                  | Passing tests                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Whitespace-only update                    | `publish-update` › A4: an update containing only whitespace (empty, spaces, mixed whitespace); `edit-delete-update` › rejects whitespace only like a new update; e2e A4                                                                                                                                                                                                                                |
| Over-limit update                         | `publish-update` › A18: rejects 2001 characters…, accepts exactly 2000, counts an emoji as one character; `edit-delete-update` › rejects over 2,000 characters…; e2e A18                                                                                                                                                                                                                               |
| Connection request to a nonexistent owner | `connection-request` › A14: refuses a request to an owner who does not exist                                                                                                                                                                                                                                                                                                                           |
| Duplicate request                         | `connection-request` › A14: refuses a duplicate pending request; two simultaneous duplicate requests create one request                                                                                                                                                                                                                                                                                |
| Self-request                              | `connection-request` › A14: refuses a request to yourself, and shows no button on your own profile                                                                                                                                                                                                                                                                                                     |
| Request to an existing connection         | `connection-request` › A14: refuses a request to an owner you are already connected to, from either side                                                                                                                                                                                                                                                                                               |
| Failed sign-in                            | `sign-in` › A8: gives the same generic error for a wrong password and an unknown email; e2e A8: wrong password and unknown email get the same generic error                                                                                                                                                                                                                                            |
| Duplicate email at sign-up                | `registration` › A7: rejects a duplicate email, ignoring case…; reports a duplicate email together with other field errors; e2e A7: a duplicate email and a weak password are explained                                                                                                                                                                                                                |
| Listing missing a required field          | `create-listing` › A23: explains each missing required field and creates nothing; `edit-delete-listing` › applies the same validation as creating; e2e A23                                                                                                                                                                                                                                             |
| Invalid photo upload                      | `photo` › A11: rejects a text file named .png…; rejects a file over 5 MB…; unit `image-type`; e2e A11 (bad files are explained)                                                                                                                                                                                                                                                                        |
| Editing or deleting content you don't own | `edit-delete-update` › A19 / D13: someone else's update cannot be edited or deleted; `edit-delete-listing` › A24 / D13: gets 403 on the edit page, edit and delete; `profile` › cannot remove another owner's cat (D13); `approve-deny` › only the recipient can answer a request; `cancel-disconnect` › only the requester can cancel…; another owner cannot break up a connection between two others |
| Non-admin attempting an admin action      | `admin` › A9 / D13: a non-admin gets forbidden on the owners page and on promote; `admin-categories` › A22 / D13: gets forbidden on every category page and action; `moderation-queue` › A26 / D13: forbids owners from the queue and its actions; e2e A9: a non-admin… is forbidden from admin pages; e2e A22 (owners are forbidden)                                                                  |
| No results in listings                    | `browse-listings` › A5: shows a clear message and a way to clear the filter; treats an unknown category as no results; e2e A3 filter + A5                                                                                                                                                                                                                                                              |
| No results in search                      | `search` › A12: shows a clear no-results message (D13); e2e A12 (no match is explained)                                                                                                                                                                                                                                                                                                                |
| No results in the directory               | `directory` › A13: explains a state or city with no owners (D13)                                                                                                                                                                                                                                                                                                                                       |

## T26.3: scope review

- **D9 non-goals.** No checkout, payment, cart, appointment booking or private
  messaging exists. A search of `src/`, `views/`, `scripts/` and the Prisma
  schema finds none of those terms outside flash/error-message plumbing.
- **Data model.** User, Session, Cat, ConnectionRequest, Connection, Update,
  Category and Listing. Each one maps to D1–D7.
- **Routes.** Every route belongs to a planned task:
  - health (T01); register and sign-in/out (T03, T04); admin owners (T05)
  - profile, cats and photos (T06, T07); owner pages (T08); search (T09);
    directory (T10)
  - connect, requests, approve/deny/cancel and disconnect (T11–T14)
  - updates and feed (T15–T18)
  - admin categories (T20); listings create, edit/delete, browse and details
    (T21–T24); admin moderation (T25)
- **Runtime dependencies.** Express, express-session, EJS, helmet, multer,
  argon2 and Prisma with its SQLite adapter. No service outside the machine is
  used (N8: local only).
- **Excluded by decision, and not built.** Password reset, email verification
  and account deletion (N5); demoting admins (T05 scope); image resizing and
  cat photos (T07 scope).
- **Small additions inside planned scope.** Each is recorded in that task's
  evidence:
  - flash messages after actions
  - a "Requests (n)" count in the navigation
  - an admin "Moderation (n)" count
  - categories that link to the filtered list from the details page

No feature outside D1–D13 was found.
