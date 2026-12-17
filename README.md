# Revisit

A spaced-repetition tracker for coding problems.

## 1. What it is and the problem it solves

Most people solve coding problems once and forget the approach weeks later. Revisit helps track every problem and attempt (outcome, time, confidence), identify weak topics, and schedule revisions using spaced repetition in the user's timezone. A daily queue prioritises overdue problems, while a dashboard tracks streaks, activity, and weak areas so users always know what to practise next.

## 2. Features

- Log coding problems with platform, difficulty, topics, URL and notes
- Log attempts (outcome, minutes, confidence, note). The next review date is scheduled automatically (SM-2 variant)
- Today's review queue, ordered by how overdue each problem is
- Dashboard: counts, streaks, last 7 days, weakest topics
- Search, filter and paginate problems
- Edit and delete problems
- Email and password accounts with an httpOnly cookie session

## 3. Tech stack

| Layer       | Technology                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| Server      | Node 20.6 or newer, TypeScript, Express 5, Mongoose, Zod, bcrypt, jsonwebtoken, cookie-parser, Luxon |
| Client      | React 19, TypeScript, Vite, react-router-dom, plain CSS                                              |
| Database    | MongoDB                                                                                              |
| Tests       | Vitest, Supertest, mongodb-memory-server, React Testing Library, jsdom                               |
| Dev tooling | tsx (server dev runner), concurrently (runs both dev servers)                                        |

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

| Folder                   | Contents                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `client/src/pages`       | One component per page (login, register, dashboard, problems, problem detail, add problem) |
| `client/src/components`  | Forms, lists, dialog, layout, route guards                                                 |
| `client/src/api`         | One `fetch` wrapper, request and response types, error message mapping                     |
| `client/src/hooks`       | `useAuth`, `useAsync`                                                                      |
| `server/src/config`      | Environment loading and validation                                                         |
| `server/src/models`      | Mongoose models (`User`, `Problem` with embedded attempts)                                 |
| `server/src/schemas`     | Zod schemas for every request                                                              |
| `server/src/routes`      | Route definitions only                                                                     |
| `server/src/controllers` | Request in, response out                                                                   |
| `server/src/services`    | Business logic: scheduler, problems, stats, auth, clock                                    |
| `server/src/middleware`  | Auth, validation, error handler                                                            |
| `server/src/tests`       | Server tests                                                                               |
| `scripts`                | `smoke.mjs`, a smoke test for a running server                                             |
| `docs`                   | Spec, decisions, verification runbook, Code0 log                                           |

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

| Variable      | Meaning                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `PORT`        | Server port. Defaults to 5000                                                                                     |
| `MONGODB_URI` | MongoDB connection string. Required                                                                               |
| `JWT_SECRET`  | Secret used to sign tokens. Required. In production it must not be `change-me` and must be at least 16 characters |
| `NODE_ENV`    | `development`, `production` or `test`. Defaults to `development`                                                  |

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

| Screen                              | File                                                                |
| ----------------------------------- | ------------------------------------------------------------------- |
| Log in                              | [01-login.png](docs/screenshots/01-login.png)                       |
| Dashboard                           | [02-dashboard.png](docs/screenshots/02-dashboard.png)               |
| Problems list                       | [03-problems.png](docs/screenshots/03-problems.png)                 |
| Problem detail with attempt history | [04-problem-detail.png](docs/screenshots/04-problem-detail.png)     |
| Add problem                         | [05-add-problem.png](docs/screenshots/05-add-problem.png)           |
| Log attempt dialog                  | [06-log-attempt.png](docs/screenshots/06-log-attempt.png)           |
| Validation error in plain wording   | [07-validation-error.png](docs/screenshots/07-validation-error.png) |
| Mobile dashboard                    | [08-mobile-dashboard.png](docs/screenshots/08-mobile-dashboard.png) |

Demo (short walkthrough: log in, dashboard, log an attempt, filter, add a problem): [revisit-demo.gif](https://pub-7338747adb9945d49e277567e5690dcf.r2.dev/revisit-demo.gif)

## 8. Testing

| What                     | How                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Scheduler                | A table of 21 hand-written cases, run through `nextSchedule` with fixed dates and time zones                                 |
| Attempts and concurrency | Supertest against an in-memory MongoDB: the schedule updates, extra practice leaves it alone, simultaneous attempts give 409 |
| Auth                     | Register, duplicate email, login, wrong password, `me`, logout, no password hash in any response                             |
| Ownership                | Another user's problem returns 404 for read, change and delete                                                               |
| Validation               | Bad bodies, malformed JSON, bad ids, unknown PATCH fields, `attemptedAt` from the client                                     |
| Queue and stats          | Hand-checked fixtures, including time zone boundaries, streaks and topic mastery                                             |
| Config and errors        | Environment validation and the error envelope                                                                                |
| Client                   | React Testing Library tests for forms, pages, the fetch wrapper, error messages and the auth hook                            |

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

I wrote the specification first (`docs/SPEC.md`, drafted in a Claude chat) and had Code0 review it before any code existed. Code0 found 7 contradictions and many ambiguities, and the amendments went back into the spec. After that I built the app one phase at a time with one prompt per phase: auth, problems CRUD, scheduler and attempts, queue and stats, then the client pages. For the scheduler and for queue and stats, the tests were written before the implementation, so Code0 had to make failing tests pass. I reviewed the diffs and checked each phase by running the tests and trying the live app.

### Code0 activities

| #   | Task                                          | How Code0 helped                                                                                                                                                                                                       | What I verified                                                                                                                                                                  | Outcome                                                                                |
| --- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | Review the spec before coding                 | Found 7 contradictions and many ambiguities. It exposed two real design errors: my claim that logging an attempt was "one atomic write" (it is read, compute, write), and same-day repeats inflating review intervals. | The spec diff contained only the 27 amendments requested. Both fixes were later covered by tests: the stale-version 409 test and the early-practice rows in the scheduler table. | Spec amended. A `version` check and an early-practice rule were added.                 |
| 2   | Implement the scheduler against failing tests | Implemented `nextSchedule` against a 21-row table of expected results that existed before the code.                                                                                                                    | The scheduler tests pass as part of the 305-test server suite (three clean runs on 17 Dec 2026).                                                                                 | Pure, timezone-aware scheduler with the SM-2 variant described in `docs/DECISIONS.md`. |
| 3   | Attempts route with optimistic concurrency    | Wrote the route that updates only if the stored `version` still matches, and returns 409 otherwise.                                                                                                                    | A live check of 8 parallel attempts on one problem gave 4 created and 4 conflicts. Stored attempts, successes and `version` were all equal, so no update was lost.               | Concurrent attempts cannot silently overwrite each other.                              |
| 4   | Queue and stats aggregations                  | Wrote the queue query and the aggregation pipelines for streaks, seven-day counts and topic mastery in the user's timezone.                                                                                            | Automated queue and stats tests, including time zone day boundaries, and a live check that one user never sees another user's data.                                              | Dashboard numbers match the definitions in `docs/DECISIONS.md`.                        |

### What Code0 got wrong

- **Misleading login error.** Code0 showed "OAuth session expired and could not be refreshed" when the real cause was the separate `claude` command not being logged in. Running `claude`, then `/login`, then reloading VS Code fixed it. Details are in `docs/CODE0_LOG.md` (F1).
- **Raw validation text in the UI.** The Log attempt dialog showed "Too small: expected number to be >=1" for an empty time field instead of a plain message. I found it in a live check of the UI.

### What I wrote myself

- I chose the app idea after rejecting several alternatives, and I agreed to cut CSV import and export to protect testing time.
- The problem statement in section 1, in my own words.
- The project decisions recorded in `docs/DECISIONS.md`.

### Where I used Claude instead of Code0

These were done in a Claude chat or with Claude Code, not Code0, so the opening statement stays accurate:

- The first draft of `docs/SPEC.md` and its 27 amendments.
- A draft scheduler test table (21 rows) and a queue and stats test fixture, cross-checked against an independent reference calculation.
- Live API and UI checks of each phase, run against the local app with throwaway accounts.
- `scripts/smoke.mjs`, the end-to-end smoke script.
- Documentation drafts: README, `docs/DECISIONS.md` and `docs/VERIFICATION.md`.
- The visual redesign of the client (`client/src`: styles, layout, toasts, confirm dialog, icons), done with Claude Code on 17 Dec 2026 after the Code0 client pages. The delete confirmation moved from `window.confirm` to a `<dialog>`, and one test was updated to match.
- `scripts/seed-demo.ts`, which fills a throwaway database for the screenshots.
- The 17 mutation checks in `docs/VERIFICATION.md`.
