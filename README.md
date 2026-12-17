# Revisit

A spaced-repetition tracker for coding problems.

## 1. What it is and the problem it solves

[YOU: your own 4 to 6 sentences, from your own experience. Who has the problem, what they do today, what goes wrong, what this app changes. No invented statistics. This must match the Problem statement in docs/SPEC.md.]

## 2. Features

- Log coding problems with platform, difficulty, topics, URL and notes
- Log attempts (outcome, minutes, confidence, note). The next review date is scheduled automatically (SM-2 variant)
- Today's review queue, ordered by how overdue each problem is
- Dashboard: counts, streaks, last 7 days, weakest topics
- Search, filter and paginate problems
- Edit and delete problems
- Email and password accounts with an httpOnly cookie session

## 3. Tech stack

| Layer | Technology |
|---|---|
| Server | Node 20.6 or newer, TypeScript, Express 5, Mongoose, Zod, bcrypt, jsonwebtoken, cookie-parser, Luxon |
| Client | React 19, TypeScript, Vite, react-router-dom, plain CSS |
| Database | MongoDB |
| Tests | Vitest, Supertest, mongodb-memory-server, React Testing Library, jsdom |
| Dev tooling | tsx (server dev runner), concurrently (runs both dev servers) |

## 4. Architecture

```
Browser (React app, Vite dev server :5173)
   |  fetch /api/...  (Vite proxies /api to :5000, so the cookie stays same-origin)
   v
Express (:5000)
   routes -> middleware (auth, Zod validate) -> controllers -> services -> Mongoose models
   v
MongoDB
```

| Folder | Contents |
|---|---|
| `client/src/pages` | One component per page (login, register, dashboard, problems, problem detail, add problem) |
| `client/src/components` | Forms, lists, dialog, layout, route guards |
| `client/src/api` | One `fetch` wrapper, request and response types, error message mapping |
| `client/src/hooks` | `useAuth`, `useAsync` |
| `server/src/config` | Environment loading and validation |
| `server/src/models` | Mongoose models (`User`, `Problem` with embedded attempts) |
| `server/src/schemas` | Zod schemas for every request |
| `server/src/routes` | Route definitions only |
| `server/src/controllers` | Request in, response out |
| `server/src/services` | Business logic: scheduler, problems, stats, auth, clock |
| `server/src/middleware` | Auth, validation, error handler |
| `server/src/tests` | Server tests |
| `scripts` | `smoke.mjs`, a smoke test for a running server |
| `docs` | Spec, decisions, verification runbook, Code0 log |

Logging an attempt: the request body is validated with Zod, then the scheduler computes the new schedule from the stored one. The server then updates the problem with a filter on its `version`, pushing the attempt and incrementing the version. If the version no longer matches, the API returns 409 and the client can retry. The updated problem is returned.

`docs/DECISIONS.md` holds the design decisions and their trade-offs.

## 5. Setup

Prerequisites:
- Node 20.6 or newer (the server dev script uses `--env-file`)
- MongoDB running locally on the default port, or a MongoDB Atlas connection string

Steps (Windows PowerShell shown; use `cp` on macOS and Linux):

```
git clone <repo-url>
cd Revisit
npm install
npm install --prefix server
npm install --prefix client
copy server\.env.example server\.env
```

Then edit `server/.env`. The variables are:

| Variable | Meaning |
|---|---|
| `PORT` | Server port. Defaults to 5000 |
| `MONGODB_URI` | MongoDB connection string. Required |
| `JWT_SECRET` | Secret used to sign tokens. Required. In production it must not be `change-me` and must be at least 16 characters |
| `NODE_ENV` | `development`, `production` or `test`. Defaults to `development` |

Set `JWT_SECRET` to your own random value. The server refuses to start if `MONGODB_URI` or `JWT_SECRET` is missing.

## 6. Run

Development, from the repo root. This starts the server on port 5000 and the client on port 5173:

```
npm run dev
```

Open http://localhost:5173.

Tests:

```
npm test                     # server tests, then client tests
npm test --prefix server     # server only
npm test --prefix client     # client only
```

The first server test run downloads a MongoDB binary.

Type check:

```
npm run typecheck --prefix server
npm run typecheck --prefix client
```

Build the client:

```
npm run build --prefix client
```

Smoke test, with MongoDB and `npm run dev` running:

```
node scripts/smoke.mjs
```

See `docs/VERIFICATION.md` for how to check everything, including the manual UI checklist.

## 7. Screenshots and demo

Screenshots use demo data from `scripts/seed-demo.ts` (42 problems, 136 attempts, one demo user). Run it against a throwaway database, never your real one.

| Screen | File |
|---|---|
| Log in | [01-login.png](docs/screenshots/01-login.png) |
| Dashboard | [02-dashboard.png](docs/screenshots/02-dashboard.png) |
| Problems list | [03-problems.png](docs/screenshots/03-problems.png) |
| Problem detail with attempt history | [04-problem-detail.png](docs/screenshots/04-problem-detail.png) |
| Add problem | [05-add-problem.png](docs/screenshots/05-add-problem.png) |
| Log attempt dialog | [06-log-attempt.png](docs/screenshots/06-log-attempt.png) |
| Validation error in plain wording | [07-validation-error.png](docs/screenshots/07-validation-error.png) |
| Mobile dashboard | [08-mobile-dashboard.png](docs/screenshots/08-mobile-dashboard.png) |

[YOU: add the demo video link (60 to 90 seconds).]

## 8. Testing

| What | How |
|---|---|
| Scheduler | A table of 21 hand-written cases, run through `nextSchedule` with fixed dates and time zones |
| Attempts and concurrency | Supertest against an in-memory MongoDB: the schedule updates, extra practice leaves it alone, simultaneous attempts give 409 |
| Auth | Register, duplicate email, login, wrong password, `me`, logout, no password hash in any response |
| Ownership | Another user's problem returns 404 for read, change and delete |
| Validation | Bad bodies, malformed JSON, bad ids, unknown PATCH fields, `attemptedAt` from the client |
| Queue and stats | Hand-checked fixtures, including time zone boundaries, streaks and topic mastery |
| Config and errors | Environment validation and the error envelope |
| Client | React Testing Library tests for forms, pages, the fetch wrapper, error messages and the auth hook |

Time in tests is controlled by faking `Date` or the injectable clock, so nothing depends on the real date.

Measured on 2026-12-17: the server has 305 tests in 12 files, all passing in three runs in a row. The client has 75 tests in 10 files, all passing. Both type checks pass.

Test strength was checked with 17 mutation checks (break the code on purpose, a test must fail), run with Claude Code on 2026-12-17. All 17 were caught by at least one test and every file was restored with a matching diff hash. The full table is in [docs/VERIFICATION.md](docs/VERIFICATION.md). That is a sample of 17 changes, not proof that no gap exists.

Limits of the tests:
- API tests use an in-memory MongoDB, not Atlas.
- There is no automated browser test suite. On 2026-12-17 Claude Code drove the app in a real browser (login, dashboard, log attempt, add problem, filters, validation error, a 400 px view). `docs/VERIFICATION.md` has the manual checklist for the rest.
- No load or performance tests.

## 9. Known limitations

- Two simultaneous attempts on one problem: one wins and the others get 409. The client must retry.
- Timezone cannot be changed after registration.
- Past attempts cannot be added or imported.
- No password reset, email verification or rate limiting.
- Registration reveals whether an email is taken.
- No refresh tokens. The session ends after 7 days. Logout does not invalidate the token.
- No CSV import or export.
- Attempts are never edited or deleted individually, only with the whole problem.
- Hosting and deployment were not set up.

## AI development experience

Planning, specification and documentation drafts were prepared in a Claude chat and with Claude Code. All application code was written with Code0. I reviewed and verified the code myself.

### How I used Code0

[YOU: 4 to 6 sentences about your real workflow: spec-first, small prompts per phase, always reading the diff, tests written before implementation where possible.]

### Code0 activities

| # | Task | How Code0 helped | What I independently verified | Outcome (commit) |
|---|---|---|---|---|
| 1 | [YOU] | [YOU] | [YOU] | [YOU] |
| 2 | [YOU] | [YOU] | [YOU] | [YOU] |
| 3 | [YOU] | [YOU] | [YOU] | [YOU] |

[YOU: fill from docs/CODE0_LOG.md. Only real activities. 3 to 5 rows.]

### What Code0 got wrong

[YOU: real mistakes you caught, with where you found them. For example the misleading "OAuth session expired" login message was actually a missing `claude` login (finding F1 in docs/CODE0_LOG.md).]

### What I wrote myself

[YOU: the problem statement, the decisions, the test cases you changed, the explanations you can give.]
