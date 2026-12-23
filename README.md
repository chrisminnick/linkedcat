# LinkedCat 🐾

A professional network for cat owners. Like LinkedIn, but the résumés belong to the cats.

## Features

- **Profiles** for owners (headline, location, about), each listing their cats with breed, age, a job title, and a bio
- **Cat skills and endorsements**: add skills like "Box Testing" and let your connections endorse them
- **Feed**: post updates (optionally tagging one of your cats), give posts a 😻 Purr, and comment
- **My Network**: send, accept, and ignore connection requests, plus "people you may know"
- **Gigs**: post and apply for cat sitting, adoptions, volunteering, playdates, and grooming, filtered by type. Posters see who applied.
- **Messaging**: one-to-one conversations
- **Search** across owners and cats

## Running it

Requires Node.js 22.13 or later. It uses the built-in `node:sqlite` module, so nothing native has to compile.

```sh
npm install
npm start        # http://localhost:3100
npm test         # API tests against an in-memory database
```

On first run it creates `linkedcat.db` and seeds demo data. Every demo account uses the password `meow1234`:
`maya@example.com`, `diego@example.com`, `priya@example.com`, `sam@example.com`.

Use the `PORT` and `DB_PATH` environment variables to change the port or the database location. Delete `linkedcat.db` to reset the data.

## Structure

- `server.js`: Express app and JSON API under `/api`
- `db.js`: SQLite schema, password hashing (scrypt), and seed data
- `public/`: single-page frontend in plain HTML, CSS, and JS with hash routing
- `test/api.test.js`: end-to-end API tests using `node:test`
