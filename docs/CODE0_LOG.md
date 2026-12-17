# Code0 usage report

Tool: Code0 (VS Code extension). Mode(s) used: [YOU]. Model/limits notes: [YOU].

Evidence in the repo: `.code0/tasks/*.md` holds the prompt and task list of each Code0 plan (8 files). The plans themselves are outside the repo. Commit hashes below come from `git log`.

## Summary table

| # | Task | How Code0 helped | What I verified myself | Outcome |
|---|---|---|---|---|
| 1 | Auth API (user model, schemas, middleware, error envelope, routes) | Implemented the plan in 9 steps, one commit per step [CONFIRM] | Supertest API tests per spec auth rule; typecheck | `0a4fa38`..`31bb481` |
| 2 | Attempts API with optimistic concurrency, injectable clock, `firstAttempt` | Implemented the service functions, the conditional write and the 409/404 split | Concurrency tests (two simultaneous writes, one wins); mutation d | `b808577`..`e0907a4` |
| 3 | Queue and stats endpoints | Implemented `services/stats.ts`, controllers, routes against an existing test file | Fixture users A to D; mutations f to k | `97fabfb` |
| 4 | Client dashboard | Built the stats api, hook, components and page | Client tests; checked in a browser [CONFIRM] | `368d544`..`ae33973` |

## Activities

### Activity 1: Auth API
- Date and phase: 16 Dec 2026, server phase.
- Prompt (from `.code0/tasks/6b21a624d7eb80308e1335df.md`): "Implement per docs/SPEC.md: the User model, the Zod schemas, validate and auth middleware, the central errorHandler with the exact error envelope and codes, and routes POST /auth/register, /auth/login, /auth/logout and GET /auth/me. Business logic in services/, controllers thin. Express handling for malformed JSON and unknown routes (404 NOT_FOUND). API tests with Supertest and mongodb-memory-server covering each case in the spec's Auth rules. Do not implement problems yet."
- What Code0 produced: the commits `c0186b3`, `f4ac994`, `4bccbf2`, `92a60c0`, `f2bd625`, `e9f0b25`, `7674a72`, `31bb481`.
- Where Code0 was wrong or incomplete: [YOU]. Git shows one repeated title ("Auth middleware, controllers, routes and app wiring", `f2bd625` and `e9f0b25`) and a later commit `b5ef555` that removed `server/.env.local` from version control. [YOU: say whether the tracked `.env.local` came from Code0 or from you.]
- What I independently verified, and how: [YOU]. Today the auth suite passes (40 tests) and mutation n (register response includes `passwordHash`) makes 3 of them fail.
- Outcome and commit: `31bb481`.

### Activity 2: Attempts API and concurrency
- Date and phase: 16 Dec 2026, server phase.
- Prompt (from `.code0/tasks/6b2284db86ad9a17e29169f8.md`, shortened): add an injectable clock; `POST /api/problems/:id/attempts` with a strict body; load the problem and the user's timezone, compute the schedule, then a conditional `findOneAndUpdate` on `{ _id, userId, version }` with `$push`, `$set` and `$inc`; 409 CONFLICT "Problem changed, retry" if the problem still exists but nothing matched, else 404; enable `firstAttempt` on create. "Read, compute and conditional write are separate small functions. No queue or stats."
- What Code0 produced: `b808577` (clock), `f53d2b4` (schema), `fefb455` (service functions), `dec49a2` (`firstAttempt`), `54014cb` and `e0907a4` (attempts API and concurrency tests), `9c873c1` (`firstAttempt` tests).
- Where Code0 was wrong or incomplete: [YOU]. Note for you: `scheduler.ts` and `scheduler.test.ts` arrive together in `b808577`, so git cannot show whether the tests were written first.
- What I independently verified, and how: [YOU]. Today: 305 of 305 server tests pass. Mutation d (remove `version` from the update filter) makes 6 tests fail, and mutations a, b, c and e (scheduler) each make at least one scheduler test fail.
- Outcome and commit: `e0907a4`.

### Activity 3: Queue and stats endpoints
- Date and phase: 16 Dec 2026, server phase.
- Prompt (from `.code0/tasks/6b22c591aed68358e151ee39.md`): "Implement GET /api/queue/today, GET /api/stats/summary and GET /api/stats/topics exactly as docs/SPEC.md says so server/src/tests/stats.test.ts passes. Logic in server/src/services/stats.ts; controllers thin; per-user filtering; user timezone; Mongo aggregation for topic stats and daily counts; injectable clock; Zod validation; 401 when unauthenticated. No test file changes, no new deps."
- What Code0 produced: `97fabfb` (stats service) with controllers, routes and wiring.
- Where Code0 was wrong or incomplete: [YOU]. Note for you: the stats code and `stats.test.ts` also arrive in the same commit.
- What I independently verified, and how: [YOU]. Today: mutations f (remove the `userId` filter from the topic query), g (UTC instead of the user's timezone for daily counts), h (`$lt` to `$lte` at the queue boundary), i (first attempt instead of latest), j (threshold 3 to 2) and k (remove the ease tie-break) each make stats tests fail.
- Outcome and commit: `97fabfb`.

### Activity 4: Client dashboard
- Date and phase: 17 Dec 2026, client phase.
- Prompt (from `.code0/tasks/6b22d674aed68358e151f5b7.md`): "Client Dashboard page: today's queue, summary numbers with CSS bars for 7-day counts, weakest topics (enoughData, lowest mastery first, max 5); each section with loading/empty/error + retry. No server changes."
- What Code0 produced: `368d544`, `ae33973`, `9ba594c`.
- Where Code0 was wrong or incomplete: [YOU]. A live check found the Log attempt dialog showing the raw Zod text "Too small: expected number to be >=1" (finding F3 below).
- What I independently verified, and how: [YOU]. Today: 75 of 75 client tests pass; mutation p (queue without `daysOverdue`) fails the dashboard test.
- Outcome and commit: `ae33973`.

## Findings about Code0 itself

### F1 Misleading login error
When the separate `claude` command was not logged in, Code0 showed "Failed to authenticate: OAuth session expired and could not be refreshed". The fix was running `claude`, `/login`, then reloading VS Code. The message points at the wrong thing. Evidence: screenshot [YOU: file name], observed about 01:16 IST on 15 Dec 2026.

### F2 Monthly usage limit reached mid-assessment
Code0 reached its monthly usage limit on 17 Dec 2026 at about 02:30 IST. [YOU: exact message, screenshot, what you did, whether Frigga replied.]

### F3 Raw validation text shown to the user
A live check in a Claude chat's built-in browser found the Log attempt dialog showing "Too small: expected number to be >=1". The client now maps this to "Enter a number of minutes, at least 1" in `client/src/api/messages.ts`, covered by `messages.test.ts`. Status: fixed. [YOU: confirm whether the original wording came from Code0 code.]

## Work not done with Code0

Be clear about this when you answer questions. These parts of the repo were written with Claude Code, not Code0: `scripts/smoke.mjs`, `scripts/seed-demo.ts`, the visual redesign of `client/src` (styles, layout, toasts, confirm dialog, icons), the mutation checks, and the docs. See the AI section of the README.

## Reflection

[YOU: 5 to 8 sentences. What Code0 is good at, where it needed supervision, what you would do differently. Evidence-based, no praise filler.]
