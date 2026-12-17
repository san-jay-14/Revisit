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

People who practise coding problems for interviews solve a problem once, move on, and forget the approach a few weeks later. Most keep no record beyond a solved count on the platform, so they cannot tell which problems are about to fade, which topics are weak, or what to practise today. Revisit is a place to log each problem and each attempt (outcome, time taken, confidence). From those attempts it works out when to see the problem again, using a spaced-repetition schedule in the user's own timezone, and shows a queue of what is due today, with overdue items first. A dashboard shows streaks, attempts over the last seven days and the weakest topics, so the next session starts with what is most likely to be forgotten. This statement was written by Claude Code from what the app does, not from personal experience. [CONFIRM: edit it to match what you have actually seen.]

## Stack

- Server: Node 20, TypeScript, Express, Mongoose, Zod, bcrypt, jsonwebtoken, cookie-parser, luxon. Run in dev with tsx.
- Client: React, TypeScript, Vite, react-router-dom. Dev server proxies `/api` to the server so cookies stay same-origin. Production hosting is out of scope.
  - Plain `fetch` with small hooks, plain controlled forms, plain CSS.
  - No data-fetching, form or UI libraries. `react-router-dom` is the only client dependency added beyond React, Vite and the test tools.
- Tests: Vitest everywhere. Supertest and mongodb-memory-server for API tests. React Testing Library for a few client tests.
- Dates and timezones: use Luxon. Do not hand-roll timezone math.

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
      services/      scheduler.ts, stats.ts, problems.ts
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

`docs/CODE0_LOG.md` is a table with the columns: #, Task, How Code0 helped, What I verified myself, Outcome.

## Environment variables (`server/.env.example`)

```
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/revisit
JWT_SECRET=change-me
NODE_ENV=development
```

- `PORT` defaults to 5000 and `NODE_ENV` to `development`.
- The server must refuse to start if `MONGODB_URI` or `JWT_SECRET` is missing, and print which one.
- In production (`NODE_ENV=production`), the server must also refuse to start if `JWT_SECRET` is `change-me` or shorter than 16 characters.

## Data model

### User

| Field        | Type   | Rules                                                                             |
| ------------ | ------ | --------------------------------------------------------------------------------- |
| email        | string | required, unique, trimmed, lowercased, valid email, max 254                       |
| passwordHash | string | required, never returned by the API                                               |
| timezone     | string | valid IANA zone, default `Asia/Kolkata`. Set at register, not editable afterwards |
| createdAt    | Date   | automatic                                                                         |

### Problem

| Field                | Type         | Rules                                                                                                       |
| -------------------- | ------------ | ----------------------------------------------------------------------------------------------------------- |
| userId               | ObjectId     | required, indexed, owner                                                                                    |
| title                | string       | required, trimmed, 1 to 200 characters                                                                      |
| url                  | string       | optional, http or https, max 500 (applies to the normalized value), normalized (see below)                  |
| platform             | enum         | leetcode, codeforces, hackerrank, geeksforgeeks, codechef, other. Default `other`                           |
| difficulty           | enum         | easy, medium, hard. Required                                                                                |
| topics               | string[]     | each 1 to 30 characters. Trimmed, lowercased and de-duplicated first, then more than 8 is rejected with 400 |
| notes                | string       | optional, max 5000                                                                                          |
| attempts             | Attempt[]    | embedded, append only                                                                                       |
| ease                 | number       | default 2.5, minimum 1.3, stored with 2 decimals                                                            |
| intervalDays         | number       | default 0                                                                                                   |
| repetitions          | number       | default 0 (consecutive successful reviews)                                                                  |
| nextReviewAt         | Date or null | null until the first attempt                                                                                |
| lastReviewedAt       | Date or null | null until the first attempt                                                                                |
| version              | integer      | always equals the number of attempts. A problem created with firstAttempt starts at 1                       |
| createdAt, updatedAt | Date         | automatic                                                                                                   |

Indexes: `{ userId: 1, nextReviewAt: 1 }`, and a unique partial index on `{ userId: 1, url: 1 }` whose filter is `url` being a string (`{ url: { $type: "string" } }`).

Topics are not truncated: a request with more than 8 distinct topics after normalization is rejected with `VALIDATION_ERROR`.

URL normalization: parse with `URL`, lowercase the host, drop the `#fragment`, remove the trailing slash from the path (a bare host path `/` becomes no path), keep the query string. The 500 character limit applies to the normalized value. Uniqueness is checked on the normalized value. An empty string `url` means absent: unset the field.

### Attempt (embedded in Problem)

| Field       | Type    | Rules                                                                                                                                          |
| ----------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| attemptedAt | Date    | set by the server from an injectable clock when the attempt is logged. Never accepted from the client                                          |
| outcome     | enum    | solved_alone, solved_with_hints, failed                                                                                                        |
| timeMinutes | integer | 1 to 600                                                                                                                                       |
| confidence  | integer | 1 to 5                                                                                                                                         |
| note        | string  | optional, max 1000                                                                                                                             |
| quality     | integer | 0 to 5, computed by the scheduler and stored for later analysis. A historical record: not recomputed if the problem's difficulty changes later |

Why attempts are embedded: the attempt and the schedule update are written together as one conditional update on one document, so no transaction is needed. The version field guards against two attempts computed from the same state. Record this in docs/DECISIONS.md.

## Scheduler (`services/scheduler.ts`)

A pure function. No database, no clock reads. The attempt time (`attemptedAt`, read from the injectable clock by the caller) and the timezone are passed in.

```
nextSchedule(state, attempt, timezone) -> { ease, intervalDays, repetitions, nextReviewAt, lastReviewedAt, quality }
```

`state` is `{ ease, intervalDays, repetitions, nextReviewAt, lastReviewedAt }`. `attempt` is `{ outcome, timeMinutes, confidence, attemptedAt, difficulty }`.

### Step 1: quality (0 to 5)

| Outcome           | Base quality |
| ----------------- | ------------ |
| solved_alone      | 5            |
| solved_with_hints | 3            |
| failed            | 1            |

Then subtract 1 if `confidence <= 3`. Subtract 1 if `timeMinutes` is above the target for the difficulty (easy 15, medium 30, hard 60). Clamp to 0 to 5.

### Step 2: scheduled review or extra practice

An attempt is a scheduled review if the problem has no schedule yet (`nextReviewAt` is null), or the local date of `attemptedAt` (in the user's timezone) is on or after the local date of `nextReviewAt`. Otherwise it is extra practice.

- Extra practice with quality 3 or more: the attempt is stored and the schedule fields (`ease`, `intervalDays`, `repetitions`, `nextReviewAt`, `lastReviewedAt`) are returned unchanged.
- Any other attempt (a scheduled review, or extra practice with quality below 3) goes through steps 3 and 4. Extra practice with quality below 3 resets as normal.

### Step 3: schedule (based on SM-2)

- If quality is below 3: `repetitions = 0`, `intervalDays = 1`. Ease is unchanged.
- Otherwise:
  - `repetitions += 1`
  - if `repetitions == 1`: `intervalDays = 1`
  - if `repetitions == 2`: `intervalDays = 6`
  - if `repetitions >= 3`: `easeX100 = round(easeBeforeUpdate * 100)`, then `intervalDays = floor((previousIntervalDays * easeX100 + 50) / 100)`. This is integer arithmetic that rounds half up, with no floating point in the interval calculation.
  - then update ease: `ease = ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)`, rounded to 2 decimals, minimum 1.3.

### Step 4: dates

`lastReviewedAt = attemptedAt`. `nextReviewAt = start of the local day of attemptedAt (in the user's timezone) + intervalDays days`, stored as UTC.

"+ intervalDays days" means calendar days in the user's timezone (Luxon `plus({ days })` on a `DateTime` in that zone), not blocks of 24 hours, so DST zones land on local midnight.

No adjustment for overdue reviews. The next interval is based on the previous interval, and the next review counts from the attempt date.

### Decisions to confirm and record in `docs/DECISIONS.md`

These are design choices. Read the public SM-2 description and confirm or change them. If you change one, change the tests with it.

1. Ease is unchanged when quality is below 3 (as in the original SM-2 text).
2. The interval uses the ease from before this attempt's update.
3. Time targets (15, 30, 60 minutes) are a heuristic.
4. Overdue reviews get no special treatment.

### Worked examples (use these to calibrate your test table)

Start state for a new problem: ease 2.5, interval 0, repetitions 0. User timezone Asia/Kolkata.

"Within target" means `timeMinutes` is at or below the difficulty's target, so there is no time penalty. Rows B and C assume the review happened when due, so each is a scheduled review.

| #   | Attempt                                                                           | q   | repetitions | intervalDays        | ease |
| --- | --------------------------------------------------------------------------------- | --- | ----------- | ------------------- | ---- |
| A   | solved_alone, confidence 5, timeMinutes within target (first attempt)             | 5   | 1           | 1                   | 2.6  |
| B   | same again, after A, reviewed when due                                            | 5   | 2           | 6                   | 2.7  |
| C   | solved_alone, confidence 4, timeMinutes within target, reviewed when due, after B | 5   | 3           | round(6 x 2.7) = 16 | 2.8  |
| D   | failed, timeMinutes within target, after C                                        | 1   | 0           | 1                   | 2.8  |
| E   | solved_with_hints, confidence 4, timeMinutes within target (first attempt)        | 3   | 1           | 1                   | 2.36 |
| F   | solved_with_hints, confidence 3, timeMinutes within target (first attempt)        | 2   | 0           | 1                   | 2.5  |

Check row C yourself: quality 5 gives ease +0.1, so 2.7 becomes 2.8, but the interval uses the ease before the update (2.7). With integer arithmetic: easeX100 = 270, floor((6 x 270 + 50) / 100) = 16.

Date check for row A: attempted 2026-12-16 10:00 IST. Start of that local day is 2026-12-16 00:00 IST. Plus 1 day is 2026-12-17 00:00 IST, which is `2026-12-16T18:30:00Z`.

### Scenarios you still have to work out yourself (aim for 12 or more rows in total)

- Solved alone but slow (over the time target).
- Solved alone, low confidence, and slow.
- Repeated quality-3 passes until the ease hits the 1.3 floor (which pass hits it?).
- A rounding case where `previousInterval x ease` ends in .5 (use the integer formula).
- Two attempts at 18:00Z and 19:00Z on the same UTC day. They are different local days in Asia/Kolkata, so they give different `nextReviewAt`.
- A review done 10 days late.
- Extra practice (attempt before the local date of `nextReviewAt`) with quality 3 or more: the attempt is stored, the schedule is unchanged.
- Extra practice with quality below 3: the schedule resets as normal.
- Hard difficulty with the 60 minute target on both sides of the boundary (60 and 61).

## API

Base path `/api`. All bodies are JSON. All routes except register and login require the auth cookie.

### Response shape

Every response object uses `id` (a string). Responses never contain `_id`, `__v` or `passwordHash`.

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

| Code             | Status | When                                                                                                                             |
| ---------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| VALIDATION_ERROR | 400    | bad body, query or params, including an invalid ObjectId. A malformed JSON body returns this code with message "Malformed JSON" |
| UNAUTHENTICATED  | 401    | missing or invalid cookie, wrong credentials                                                                                     |
| NOT_FOUND        | 404    | unknown route, or a resource that is not the caller's                                                                            |
| CONFLICT         | 409    | duplicate email, duplicate url, or an attempt that lost a version race ("Problem changed, retry")                                |
| INTERNAL_ERROR   | 500    | anything unexpected. Generic message, log the real error server side                                                             |

Another user's resource must return 404, not 403.

### Auth

- Cookie: name `token`, httpOnly, sameSite lax, secure in production, 7 day expiry. JWT payload is `{ sub: userId }`.
- Password: 8 to 72 characters (bcrypt limit), hashed with bcrypt, cost 12.
- Wrong password and unknown email return the same 401 message.
- A duplicate email on register returns 409. This reveals that an email is registered. Accepted trade-off.
- The register form sends the browser's detected IANA timezone. No route changes it afterwards.

| Method and path       | Body                             | Success                                      |
| --------------------- | -------------------------------- | -------------------------------------------- |
| POST `/auth/register` | `{ email, password, timezone? }` | 201, user (id, email, timezone), sets cookie |
| POST `/auth/login`    | `{ email, password }`            | 200, user, sets cookie                       |
| POST `/auth/logout`   | none                             | 204, clears cookie                           |
| GET `/auth/me`        | none                             | 200, user                                    |

### Problems

| Method and path               | Notes                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/problems`               | Query: `page` (default 1), `pageSize` (default 20, max 100), `topic` (trimmed and lowercased), `difficulty`, `platform`, `q` (title search, case insensitive). Escape regex characters in `q`. Sorted by `createdAt` descending. Returns `{ items, page, pageSize, total }`. Items omit `attempts` and include `attemptCount` and `lastAttemptedAt` (null if no attempts)                                     |
| POST `/problems`              | Body: problem fields, plus optional `firstAttempt` (outcome, timeMinutes, confidence, note?). With `firstAttempt`, the problem is created with its schedule computed in the same insert. Returns 201                                                                                                                                                                                                        |
| GET `/problems/:id`           | Includes attempts, newest first (sorted on read)                                                                                                                                                                                                                                                                                                                                                            |
| PATCH `/problems/:id`         | Only: title, url, platform, difficulty, topics, notes. Unknown fields are rejected. Schedule fields and attempts cannot be changed here. Changing difficulty does not recompute the stored quality of past attempts                                                                                                                                                                                          |
| DELETE `/problems/:id`        | 204                                                                                                                                                                                                                                                                                                                                                                                                         |
| POST `/problems/:id/attempts` | Body: outcome, timeMinutes, confidence, note?. The server sets `attemptedAt` from the injectable clock. It reads the problem, computes the schedule, then runs `findOneAndUpdate` with filter `{ _id, userId, version }`, `$push` the attempt, `$set` the schedule fields (unchanged for extra practice) and `$inc` version. If nothing matches, return 409 CONFLICT ("Problem changed, retry"). Returns the updated problem |

### Queue and stats

| Method and path      | Definition                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/queue/today`   | Problems with `nextReviewAt` before the start of tomorrow in the user's timezone (both due today and overdue). Problems with no attempts are excluded. Sorted by `nextReviewAt` ascending (longest overdue first), then `ease` ascending. Each item includes `daysOverdue`: whole local calendar days overdue, 0 if due today. No pagination, capped at 200 items |
| GET `/stats/summary` | `totalProblems`, `totalAttempts`, `dueToday`, `overdue`, `currentStreak`, `longestStreak`, `attemptsLast7Days`, `solvedAloneRate`                                                                                                                                                                                                                                           |
| GET `/stats/topics`  | Per topic: `topic`, `problems`, `attemptedProblems`, `attempts`, `solvedAloneRate`, `avgTimeMinutes`, `masteryPercent`, `enoughData`                                                                                                                                                                                                                                        |

Definitions:

- `dueToday`: problems whose `nextReviewAt` falls on today's local date. `overdue`: problems whose `nextReviewAt` is before today's local date. The queue contains both. The 200 item cap applies to the queue only, not to these counts.
- Streak: consecutive local calendar days with at least one attempt. If nothing is logged today yet, the streak counts back from yesterday (it only breaks when a day ends with no attempt). Use the user's timezone.
- `longestStreak`: the longest run of consecutive local calendar days with at least one attempt, over all attempts.
- `attemptsLast7Days`: 7 entries `{ date, count }`, oldest to newest, ending today in the user's timezone, zero filled, `date` formatted `YYYY-MM-DD`.
- `solvedAloneRate`: `solved_alone` attempts divided by all attempts, a fraction from 0 to 1, or null if there are no attempts.
- `avgTimeMinutes`: the mean of `timeMinutes` over attempts, rounded to one decimal, or null if there are no attempts.
- Per topic (a problem with several topics counts in each):
  - `problems`: all problems with that topic.
  - `attemptedProblems`: those with at least one attempt.
  - `attempts`: total attempts across them.
  - `masteryPercent`: among `attemptedProblems`, the percentage (rounded to an integer, 0 to 100) whose most recent attempt was `solved_alone`. Null if there are no attempted problems.
  - `enoughData`: true when `attemptedProblems >= 3`.
- `/stats/topics` is sorted by `masteryPercent` ascending (nulls last), then `attemptedProblems` descending, then `topic` ascending. The dashboard shows the first 3 topics with `enoughData`.
- Use MongoDB aggregation pipelines for topics and for the daily counts. `$dateToString` accepts a timezone.

## Client pages

| Page             | Shows                                                                          |
| ---------------- | ------------------------------------------------------------------------------ |
| Login / Register | Forms with server validation messages displayed per field                      |
| Dashboard        | Today's queue, the summary numbers, weakest topics (first 3 with `enoughData`) |
| Problems         | Filterable, searchable, paginated list                                         |
| Problem detail   | Fields, attempt history, "Log attempt" dialog, edit and delete                 |
| Add problem      | Form, with an optional first attempt                                           |

Every list shows loading, empty and error states. A page refresh keeps the user logged in (call `/auth/me` on load).

## Testing requirements

Time in tests is controlled with fake timers (or the injectable clock). Nothing depends on the real date.

Server:

- Scheduler: a table of 12 or more rows written by hand before the implementation.
- Auth: register, duplicate email, login, wrong password, me, logout, no password hash in any response.
- Ownership: user B cannot read, change or delete user A's problem (404).
- Validation: bad bodies, malformed JSON, bad ObjectId, unknown PATCH fields.
- Attempts: the schedule updates, the attempt is appended, extra practice leaves the schedule unchanged, and two simultaneous attempts on the same problem give one success and one 409.
- Queue: ordering and the due boundary in the user's timezone.
- Stats: streak (including 23:50 and 00:10 attempts), topic mastery with a tiny hand-checked dataset.

Client: a few tests covering form validation messages and queue rendering.

## Non-goals

No scraping of any platform. No AI features. No email. No social features. No deployment requirement. No CSV import and export.

## Known limitations

- The timezone is set at register and cannot be edited. A wrong zone skews the queue and streaks.
- There is no rate limiting.
- Logout only clears the cookie. The JWT stays valid until it expires.
