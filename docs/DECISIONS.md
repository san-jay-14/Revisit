# Decisions

Each entry says what was decided, why, and what it costs. Where the code and this file disagree, the code is right and this file is a bug.

## 1. Attempts are embedded in the problem document
Attempts live in an append-only array inside each problem. Logging an attempt updates the schedule and appends the attempt in one write to one document, so no transaction is needed. The cost: a problem document grows with every attempt. This is fine for a personal tracker (tens of attempts per problem). The list endpoint returns `attemptCount` and `lastAttemptedAt` so it does not need to send attempt arrays.
- Alternative rejected: a separate Attempts collection. It needs two writes or a transaction, and transactions need a replica set.
- Cost: attempts are capped by the 16 MB document limit (far beyond real use), and cross-problem attempt queries need `$unwind`.

## 2. Scheduler: an SM-2 variant, as a pure function
`nextSchedule(state, attempt, timezone)` in `server/src/services/scheduler.ts` has no database or clock access, so it is tested with a table of cases written before the implementation.
- Quality starts at 5 (solved alone), 3 (solved with hints) or 1 (failed). Minus 1 if confidence is 3 or lower. Minus 1 if the time is above the target for the difficulty (easy 15, medium 30, hard 60 minutes). Clamped to 0 to 5.
- Quality below 3 resets repetitions to 0 and the interval to 1 day, and leaves ease unchanged (as in original SM-2). Some implementations lower ease on failure too.
- Otherwise repetitions go up by 1. The interval is 1 day, then 6 days, then the previous interval times the ease from before this update.
- Ease then changes by `0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)`, rounded to 2 decimals, never below 1.3.
- The interval uses integer arithmetic on ease times 100, with half rounded up, so results do not depend on floating point.
- Overdue reviews get no special treatment. The next interval is based on the previous interval and counts from the attempt date.
- The time targets (15, 30, 60 minutes) are a heuristic and could be tuned from real data.
- Alternative rejected: computing the schedule inside the route handler. It is harder to test and mixes concerns.
- Checked against the public SM-2 description on [YOU: date]. Changes made: [YOU: what, or "none"].

## 3. Early practice does not move the schedule
An attempt is a scheduled review when the problem has no next review date yet, or the attempt's local date is on or after the local date of `nextReviewAt`. Anything earlier is extra practice. Extra practice with quality 3 or more is stored but leaves the schedule unchanged. Extra practice with quality below 3 resets as normal. Without this rule, repeating a problem several times in one day would multiply the interval.

## 4. Timezones
The user's IANA timezone is sent at registration (default `Asia/Kolkata` when none is sent) and cannot be edited later. All day boundaries (due today, streaks, daily counts) use that zone. `nextReviewAt` is the start of the attempt's local day plus the interval in calendar days, stored as UTC. Luxon does the arithmetic so daylight saving changes are handled, not hand-rolled. The cost: a user who moves country keeps the old zone.
- Why local days: an attempt at 23:30 and one at 00:30 are different days for the user, and a naive UTC day gets this wrong.

## 5. Optimistic concurrency on attempts
Logging an attempt reads the problem, computes the new schedule, then updates with a filter on `{ _id, userId, version }`, pushes the attempt and increments `version`. If another request changed the problem in between, nothing matches and the API returns 409 "Problem changed, retry". `version` always equals the number of attempts. This replaced an earlier claim that the whole thing was one atomic write, which was wrong because the schedule is computed before the write. The cost: the client must be able to retry. The attempt dialog keeps the typed values on a 409.

## 6. The server sets the attempt time
`attemptedAt` comes from an injectable clock on the server (`server/src/services/clock.ts`). Clients cannot send it (400). This stops backdating and makes tests deterministic by faking only `Date`. The cost: past attempts cannot be imported.

## 7. Authentication
A JWT with payload `{ sub: userId }` is stored in an httpOnly, SameSite=Lax cookie named `token` for 7 days (`secure` in production). Passwords are 8 to 72 characters (the bcrypt limit, also checked as 72 bytes) and hashed with bcrypt cost 12. Wrong password and unknown email return the same 401 message. There are no refresh tokens, to keep the scheme small. SameSite=Lax plus JSON-only bodies is the CSRF defence. Registering with an existing email returns 409, which reveals that the account exists. This was accepted for usability and is listed as a limitation.
- Alternative rejected: a bearer token in localStorage, which any injected script can steal.
- Cost: needs CORS and cookie configuration if the client and API are ever hosted on different sites. In development the Vite proxy keeps both on one origin.
- Logout only clears the cookie. The JWT stays valid until it expires.

## 8. Another user's data returns 404, never 403
This does not reveal that a resource exists. Every query is filtered by the authenticated `userId`.

## 9. Validation and errors
Every route validates body, query and params with Zod before touching the database. Unknown fields are rejected, so nobody can edit schedule fields through PATCH. Errors use one envelope: `{ "error": { "code", "message", "details?" } }` with codes VALIDATION_ERROR 400, UNAUTHENTICATED 401, NOT_FOUND 404, CONFLICT 409, INTERNAL_ERROR 500. Malformed JSON returns 400. Responses never contain password hashes, stack traces or internal error text.

## 10. URLs
URLs are normalized (lowercase host, no fragment, no trailing slash, query string kept). A partial unique index on `{ userId, url }` applies only when `url` is a string, so many problems can have no URL.

## 11. Pagination
`pageSize` above 100 and `page` below 1 return 400 instead of being clamped, so bugs in a client are visible.

## 12. Stats definitions
- Streak: consecutive local days with at least one attempt. If nothing is logged today yet, it counts back from yesterday.
- `solvedAloneRate` is a fraction from 0 to 1 over all attempts, or null when there are none.
- Topic mastery: among problems in the topic with at least one attempt, the percentage (integer) whose most recent attempt was solved alone. `enoughData` is true with at least 3 attempted problems.
- A topic's `problems` counts every problem with that topic, including never attempted ones. The topics response also includes `attemptedProblems`.
- Topic and daily-count queries use MongoDB aggregation pipelines with the user's timezone.
- Search is a case-insensitive title match, not full text.

## 13. Scope cuts
CSV import and export were cut to protect testing time. No scraping, no AI features, no email, no deployment.

## 14. Testing approach
Vitest everywhere. The scheduler table and the queue and stats fixtures were written before the implementations and cross-checked with an independent reference calculation. API tests use Supertest with mongodb-memory-server (a real MongoDB, not mocks) and fake only `Date`. Test strength was checked with 17 mutation checks run with Claude Code (break the code on purpose, a test must fail); all 17 were caught (see `docs/VERIFICATION.md`). Counts on 2026-12-17: 305 server tests in 12 files, 75 client tests in 10 files. The cost: the first run downloads a MongoDB binary, and the server suite is slow on a loaded machine.

## 15. Client
React with Vite, react-router-dom, plain `fetch` through one wrapper, plain CSS, and the native `<dialog>` element for the log-attempt form and the delete confirmation. No UI or form libraries. Server field errors are mapped onto form fields and rewritten in plain words.

## Known limitations
- Two simultaneous attempts on one problem: one wins and the others get 409. The client must retry.
- Timezone cannot be changed after registration. A wrong zone skews the queue and streaks.
- Past attempts cannot be added or imported.
- No password reset, email verification or rate limiting.
- Registration reveals whether an email is taken.
- No refresh tokens. The session ends after 7 days. Logout does not invalidate the token.
- No CSV import or export.
- Attempts are never edited or deleted individually, only with the whole problem.
- Hosting and deployment were not set up.
