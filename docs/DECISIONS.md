# Design Decisions

Short records of the choices that shaped the code, with the alternative I rejected and the cost of each choice.

## 1. Attempts are embedded in the Problem document

- **Choice:** each Problem stores its `attempts[]` array, plus the schedule fields (`ease`, `intervalDays`, `repetitions`, `nextReviewAt`).
- **Why:** logging an attempt and updating the schedule is one atomic write on one document, so no transaction is needed and the schedule can never disagree with the history.
- **Alternative rejected:** a separate Attempts collection. It needs two writes or a transaction, and transactions need a replica set.
- **Cost:** attempts are capped by the 16 MB document limit (far beyond real use), and cross-problem attempt queries need `$unwind`.

## 2. The scheduler is a pure function based on SM-2

- **Choice:** `services/scheduler.ts` takes the current state, the attempt and the user's timezone, and returns the new schedule. It never touches the database or reads the clock.
- **Why:** pure logic is easy to test with fixed dates, and easy to explain.
- **Alternative rejected:** computing the schedule inside the route handler. It is harder to test and mixes concerns.

## 3. Quality score from outcome, confidence and time

- **Choice:** base quality is 5 (solved alone), 3 (with hints) or 1 (failed). Subtract 1 for confidence of 3 or lower. Subtract 1 if time exceeds the target for the difficulty (easy 15, medium 30, hard 60 minutes). Clamp to 0 to 5.
- **Why:** SM-2 expects a 0 to 5 recall grade. Coding practice has more signals than a flashcard, so I use all three I already collect.
- **Cost:** the time targets are a heuristic and could be tuned from real data.

## 4. SM-2 variant details

- **Ease is unchanged when quality is below 3.** This follows the original SM-2 text. Some implementations lower ease on failure too.
- **The next interval uses the ease from before this attempt's update.** Ease is updated afterwards.
- **No adjustment for overdue reviews.** The next interval comes from the previous interval, and the next review counts from the attempt date.
- **Ease is stored rounded to 2 decimals** to avoid floating point noise in comparisons.
- **Confirm:** checked against the public SM-2 description on **\_\_** (date). Changes made: **\_\_** (or "none").

## 5. Timezones: a stored IANA zone and local-day scheduling

- **Choice:** each user has a timezone (default `Asia/Kolkata`). `nextReviewAt` is the start of the attempt's local day plus the interval in days, stored in UTC. "Due today" and the streak use the same local-day logic.
- **Why:** an attempt at 23:30 and one at 00:30 are different days for the user, and a naive UTC day gets this wrong.
- **Alternative rejected:** hand-written timezone math. I use a date library instead.

## 6. Auth: JWT in an httpOnly cookie

- **Choice:** the JWT is stored in an httpOnly, sameSite=lax cookie (secure in production). In development the Vite proxy keeps the client and API on one origin.
- **Why:** JavaScript on the page cannot read the token, which limits the damage from an XSS bug.
- **Alternative rejected:** a bearer token in localStorage, which any injected script can steal.
- **Cost:** needs CORS and cookie configuration if the client and API are ever hosted on different sites.

## 7. Another user's data returns 404

- **Choice:** requests for a problem owned by someone else return 404, not 403.
- **Why:** a 403 confirms the record exists. A 404 reveals nothing.

## 8. Validate at the edge with Zod

- **Choice:** every route validates its body, query and params with Zod before any database call. PATCH uses a strict schema, so unknown fields are rejected and nobody can edit schedule fields directly.
- **Why:** invalid input never reaches business logic, and error responses have one consistent shape.

## 9. Testing stack

- **Choice:** Vitest for server and client, Supertest for HTTP tests, mongodb-memory-server for a real MongoDB in tests.
- **Why:** one test runner, native TypeScript, and API tests that exercise real database behavior instead of mocks.
- **Cost:** the first run downloads a MongoDB binary.

## Known limitations

- Two simultaneous attempts on the same problem are both stored, but the last write decides the schedule.
- Search is a case-insensitive title match, not full text.
- Problems are entered by hand or by CSV. There is no scraping of any platform.
- Time targets in the quality score are a heuristic.
