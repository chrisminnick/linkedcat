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
```

## Run

```sh
npm start        # http://localhost:3000 (set PORT to change)
npm run dev      # restart on file changes
```

`GET /health` returns a page confirming the app is running.

## Quality gates

```sh
npm run lint       # ESLint + Prettier check
npm run typecheck  # TypeScript, no emit
npm test           # unit and integration tests (Vitest)
npm run e2e        # browser tests (Playwright, starts the app on port 3100)
```
