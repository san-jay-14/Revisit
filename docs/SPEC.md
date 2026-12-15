# Revisit: Specification (working name)

A coding-problem revision tracker with spaced repetition. Users log attempts at coding problems. The app schedules when to revisit each problem and shows which topics are weak.

## Notes for Code0 (read first)

- Follow this spec. Do not add features, routes, pages or dependencies that are not listed here.
- If something is ambiguous, or you think the spec is wrong, say so and ask. Do not guess silently.
- Keep functions small and named for what they do. No clever abstractions. No dead code.
- Business logic lives in `services/`. Controllers only parse input, call a service and shape the response.
- Every route validates input with Zod before touching the database.
- Never put a password hash, stack trace or internal error text in a response.

## Problem statement

TODO (write this yourself, in your own words, from your own experience): who has the problem, what they do today, what goes wrong, what this app changes. Only write what you have actually seen. No invented statistics.

## Stack

- Server: Node 20, TypeScript, Express, Mongoose, Zod, bcrypt, jsonwebtoken, cookie-parser. Run in dev with tsx.
- Client: React, TypeScript, Vite. Dev server proxies `/api` to the server so cookies stay same-origin.
- Tests: Vitest everywhere. Supertest and mongodb-memory-server for API tests. React Testing Library for a few client tests.
- Dates and timezones: use Luxon or date-fns-tz. Do not hand-roll timezone math.

## Repository layout

```
/
  client/
    src/ pages/ components/ api/ hooks/
  server/
    src/
      config/        env loading and validation
      models/        Mongoose models
      schemas/       Zod schemas
      routes/        route definitions only
      controllers/   request in, response out
      services/      scheduler.ts, stats.ts, problems.ts, csv.ts
      middleware/    auth.ts, validate.ts, errorHandler.ts
      tests/
      app.ts         builds the Express app (no listen)
      server.ts      connects to the database and listens
  docs/
    SPEC.md
    CODE0_LOG.md
    DECISIONS.md
  README.md
```

`app.ts` must not call `listen`, so tests can import the app directly.

## Environment variables (`server/.env.example`)

```
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/revisit
JWT_SECRET=change-me
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173
```

The server must refuse to start if `MONGODB_URI` or `JWT_SECRET` is missing, and print which one.

## Data model

### User

| Field        | Type   | Rules                                                       |
| ------------ | ------ | ----------------------------------------------------------- |
| email        | string | required, unique, trimmed, lowercased, valid email, max 254 |
| passwordHash | string | required, never returned by the API                         |
| timezone     | string | valid IANA zone, default `Asia/Kolkata`                     |
| createdAt    | Date   | automatic                                                   |

### Problem

| Field                | Type         | Rules                                                              |
| -------------------- | ------------ | ------------------------------------------------------------------ |
| userId               | ObjectId     | required, indexed, owner                                           |
| title                | string       | required, trimmed, 1 to 200 characters                             |
| url                  | string       | optional, http or https, max 500, normalized (see below)           |
| platform             | enum         | leetcode, codeforces, hackerrank, geeksforgeeks, codechef, other   |
| difficulty           | enum         | easy, medium, hard                                                 |
| topics               | string[]     | max 8, each 1 to 30 characters, trimmed, lowercased, de-duplicated |
| notes                | string       | optional, max 5000                                                 |
| attempts             | Attempt[]    | embedded, append only                                              |
| ease                 | number       | default 2.5, minimum 1.3, stored with 2 decimals                   |
| intervalDays         | number       | default 0                                                          |
| repetitions          | number       | default 0 (consecutive successful reviews)                         |
| nextReviewAt         | Date or null | null until the first attempt                                       |
| lastReviewedAt       | Date or null | null until the first attempt                                       |
| createdAt, updatedAt | Date         | automatic                                                          |

Indexes: `{ userId: 1, nextReviewAt: 1 }`, and a unique partial index on `{ userId: 1, url: 1 }` where `url` exists.

URL normalization: lowercase the host, drop the `#fragment`, drop a trailing slash, keep the query string. Uniqueness is checked on the normalized value.

### Attempt (embedded in Problem)

| Field       | Type    | Rules                                                                                                             |
| ----------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| attemptedAt | Date    | default now. Must not be in the future (allow 5 minutes of clock skew). Must not be earlier than `lastReviewedAt` |
| outcome     | enum    | solved_alone, solved_with_hints, failed                                                                           |
| timeMinutes | integer | 1 to 600                                                                                                          |
| confidence  | integer | 1 to 5                                                                                                            |
| note        | string  | optional, max 1000                                                                                                |
| quality     | integer | 0 to 5, computed by the scheduler and stored for later analysis                                                   |

Why attempts are embedded: logging an attempt and updating the schedule is one atomic write on one document, so no transaction is needed. Record this in `docs/DECISIONS.md`.

## Scheduler (`services/scheduler.ts`)

A pure function. No database, no clock reads. The current time and timezone are passed in.

```
nextSchedule(state, attempt, timezone) -> { ease, intervalDays, repetitions, nextReviewAt, lastReviewedAt, quality }
```

`state` is `{ ease, intervalDays, repetitions }`. `attempt` is `{ outcome, timeMinutes, confidence, attemptedAt, difficulty }`.

### Step 1: quality (0 to 5)

| Outcome           | Base quality |
| ----------------- | ------------ |
| solved_alone      | 5            |
| solved_with_hints | 3            |
| failed            | 1            |

Then subtract 1 if `confidence <= 3`. Subtract 1 if `timeMinutes` is above the target for the difficulty (easy 15, medium 30, hard 60). Clamp to 0 to 5.

### Step 2: schedule (based on SM-2)

- If quality is below 3: `repetitions = 0`, `intervalDays = 1`. Ease is unchanged.
- Otherwise:
  - `repetitions += 1`
  - if `repetitions == 1`: `intervalDays = 1`
  - if `repetitions == 2`: `intervalDays = 6`
  - if `repetitions >= 3`: `intervalDays = round(previousIntervalDays * easeBeforeUpdate)`
  - then update ease: `ease = ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)`, rounded to 2 decimals, minimum 1.3.

### Step 3: dates

`lastReviewedAt = attemptedAt`. `nextReviewAt = start of the local day of attemptedAt (in the user's timezone) + intervalDays days`, stored as UTC.

No adjustment for overdue reviews. The next interval is based on the previous interval, and the next review counts from the attempt date.

### Decisions to confirm and record in `docs/DECISIONS.md`

These are design choices. Read the public SM-2 description and confirm or change them. If you change one, change the tests with it.

1. Ease is unchanged when quality is below 3 (as in the original SM-2 text).
2. The interval uses the ease from before this attempt's update.
3. Time targets (15, 30, 60 minutes) are a heuristic.
4. Overdue reviews get no special treatment.

### Worked examples (use these to calibrate your test table)

Start state for a new problem: ease 2.5, interval 0, repetitions 0. User timezone Asia/Kolkata.

| #   | Attempt                                                  | q   | repetitions | intervalDays        | ease |
| --- | -------------------------------------------------------- | --- | ----------- | ------------------- | ---- |
| A   | solved_alone, confidence 5, on time (first attempt)      | 5   | 1           | 1                   | 2.6  |
| B   | same again, after A                                      | 5   | 2           | 6                   | 2.7  |
| C   | solved_alone, confidence 4, on time, after B             | 5   | 3           | round(6 x 2.7) = 16 | 2.8  |
| D   | failed, after C                                          | 1   | 0           | 1                   | 2.8  |
| E   | solved_with_hints, confidence 4, on time (first attempt) | 3   | 1           | 1                   | 2.36 |
| F   | solved_with_hints, confidence 3, on time (first attempt) | 2   | 0           | 1                   | 2.5  |

Check row C yourself: quality 5 gives ease +0.1, so 2.7 becomes 2.8, but the interval uses the ease before the update (2.7).

Date check for row A: attempted 2026-12-16 10:00 IST. Start of that local day is 2026-12-16 00:00 IST. Plus 1 day is 2026-12-17 00:00 IST, which is `2026-12-16T18:30:00Z`.

### Scenarios you still have to work out yourself (aim for 12 or more rows in total)

- Solved alone but slow (over the time target).
- Solved alone, low confidence, and slow.
- Repeated quality-3 passes until the ease hits the 1.3 floor (which pass hits it?).
- A rounding case where `previousInterval x ease` ends in .5.
- An attempt at 23:30 IST versus 00:30 IST on the same real day: different local day, different `nextReviewAt`.
- A review done 10 days late.
- A backdated attempt. It must be rejected if earlier than `lastReviewedAt`.
- Hard difficulty with the 60 minute target on both sides of the boundary (60 and 61).

## API

Base path `/api`. All bodies are JSON. All routes except register and login require the auth cookie.

### Error format

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input",
    "details": [{ "path": "email", "message": "Invalid email" }]
  }
}
```

| Code             | Status | When                                                                 |
| ---------------- | ------ | -------------------------------------------------------------------- |
| VALIDATION_ERROR | 400    | bad body, query or params, including an invalid ObjectId             |
| UNAUTHENTICATED  | 401    | missing or invalid cookie, wrong credentials                         |
| NOT_FOUND        | 404    | unknown route, or a resource that is not the caller's                |
| CONFLICT         | 409    | duplicate email, duplicate url                                       |
| INTERNAL_ERROR   | 500    | anything unexpected. Generic message, log the real error server side |

Another user's resource must return 404, not 403.

### Auth

- Cookie: name `token`, httpOnly, sameSite lax, secure in production, 7 day expiry. JWT payload is `{ sub: userId }`.
- Password: 8 to 72 characters (bcrypt limit), hashed with bcrypt.
- Wrong password and unknown email return the same 401 message.

| Method and path       | Body                             | Success                                      |
| --------------------- | -------------------------------- | -------------------------------------------- |
| POST `/auth/register` | `{ email, password, timezone? }` | 201, user (id, email, timezone), sets cookie |
| POST `/auth/login`    | `{ email, password }`            | 200, user, sets cookie                       |
| POST `/auth/logout`   | none                             | 204, clears cookie                           |
| GET `/auth/me`        | none                             | 200, user                                    |

### Problems

| Method and path               | Notes                                                                                                                                                                                                                                              |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/problems`               | Query: `page` (default 1), `pageSize` (default 20, max 100), `topic`, `difficulty`, `platform`, `q` (title search, case insensitive). Escape regex characters in `q`. Sorted by `createdAt` descending. Returns `{ items, page, pageSize, total }` |
| POST `/problems`              | Body: problem fields, plus optional `firstAttempt`. With `firstAttempt`, the problem is created with its schedule computed in the same insert. Returns 201                                                                                         |
| GET `/problems/:id`           | Includes attempts, newest first                                                                                                                                                                                                                    |
| PATCH `/problems/:id`         | Only: title, url, platform, difficulty, topics, notes. Unknown fields are rejected. Schedule fields and attempts cannot be changed here                                                                                                            |
| DELETE `/problems/:id`        | 204                                                                                                                                                                                                                                                |
| POST `/problems/:id/attempts` | Body: outcome, timeMinutes, confidence, note?, attemptedAt?. Computes the schedule and appends the attempt in one atomic update. Returns the updated problem                                                                                       |

### Queue and stats

| Method and path      | Definition                                                                                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/queue/today`   | Problems with `nextReviewAt` before the start of tomorrow in the user's timezone. Problems with no attempts are excluded. Sorted by `nextReviewAt` ascending (longest overdue first), then `ease` ascending. Each item includes `daysOverdue` (0 if due today) |
| GET `/stats/summary` | `totalProblems`, `totalAttempts`, `dueToday`, `overdue`, `currentStreak`, `longestStreak`, `attemptsLast7Days` (array of 7 `{ date, count }` in the user's timezone), `solvedAloneRate`                                                                        |
| GET `/stats/topics`  | Per topic: `problems`, `attempts`, `solvedAloneRate`, `avgTimeMinutes`, `masteryPercent`, `enoughData`                                                                                                                                                         |

Definitions:

- Streak: consecutive local calendar days with at least one attempt. If nothing is logged today yet, the streak counts back from yesterday (it only breaks when a day ends with no attempt). Use the user's timezone.
- Topic mastery: among problems in the topic with at least one attempt, the percentage whose most recent attempt was `solved_alone`. `enoughData` is true when the topic has at least 3 attempted problems. Weakest topics are the lowest mastery among topics with `enoughData`.
- Use MongoDB aggregation pipelines for topics and for the daily counts. `$dateToString` accepts a timezone.

### CSV (build last, cut first if short on time)

| Method and path   | Notes                                                                                                                                                                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/import`    | CSV upload, max 1 MB and 500 rows. Columns: `title,url,platform,difficulty,topics,notes`. Topics are separated by semicolons. Rows with a duplicate url are skipped. Returns `{ created, skipped, errors: [ { row, message } ] }`. Importing twice creates nothing new |
| GET `/export.csv` | Columns: `title,url,platform,difficulty,topics,notes,attempts,nextReviewAt`                                                                                                                                                                                            |

## Client pages

| Page             | Shows                                                          |
| ---------------- | -------------------------------------------------------------- |
| Login / Register | Forms with server validation messages displayed per field      |
| Dashboard        | Today's queue, the summary numbers, weakest topics             |
| Problems         | Filterable, searchable, paginated list                         |
| Problem detail   | Fields, attempt history, "Log attempt" dialog, edit and delete |
| Add problem      | Form, with an optional first attempt                           |

Every list shows loading, empty and error states. A page refresh keeps the user logged in (call `/auth/me` on load).

## Testing requirements

Server:

- Scheduler: a table of 12 or more rows written by hand before the implementation.
- Auth: register, duplicate email, login, wrong password, me, logout, no password hash in any response.
- Ownership: user B cannot read, change or delete user A's problem (404).
- Validation: bad bodies, bad ObjectId, unknown PATCH fields.
- Attempts: the schedule updates, the attempt is appended, a backdated attempt is rejected.
- Queue: ordering and the due boundary in the user's timezone.
- Stats: streak (including 23:50 and 00:10 attempts), topic mastery with a tiny hand-checked dataset.

Client: a few tests covering form validation messages and queue rendering.

## Non-goals

No scraping of any platform. No AI features. No email. No social features. No deployment requirement. Known limitation to document: two simultaneous attempts on the same problem are both stored, but the last write decides the schedule.
