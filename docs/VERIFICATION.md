# Verification runbook

How to check that Revisit works. Commands are for Windows PowerShell from the repo root unless stated. Script names come from the `package.json` files.

## 1. Automated checks

```
cd server
npm test              # run 3 times, record passed and failed each time
npm run typecheck     # same as npx tsc --noEmit
cd ../client
npm test
npm run typecheck
npm run build         # runs tsc --noEmit, then vite build
```

From the repo root, `npm test` runs the server tests and then the client tests.

The first server run downloads a MongoDB binary through mongodb-memory-server. If that run fails with "Cannot unlock file ... mongodb-binaries ... .lock", run it again. This happened once on Claude Code's first run, while another process was using the same cache, and did not repeat.

### Recorded results

| Date | Who ran it | Check | Result |
|---|---|---|---|
| 2026-12-17 | Claude Code | `npx tsc --noEmit` in server | exit 0 |
| 2026-12-17 | Claude Code | `npx tsc --noEmit` in client | exit 0 |
| 2026-12-17 | Claude Code | server `vitest run`, run 1 | 11 files passed, 1 file failed to start (MongoDB binary lock error, see above); 302 tests passed, 3 not run |
| 2026-12-17 | Claude Code | server `vitest run`, run 2 | 12 of 12 files passed, 305 of 305 tests passed |
| 2026-12-17 | Claude Code | server `vitest run`, run 3 | 12 of 12 files passed, 305 of 305 tests passed |
| 2026-12-17 | Claude Code | server `vitest run`, run 4 | 12 of 12 files passed, 305 of 305 tests passed |
| 2026-12-17 | Claude Code | client `vitest run` | 10 of 10 files passed, 75 of 75 tests passed |
| 2026-12-17 | Claude Code | server `vitest run --no-file-parallelism` (machine was low on memory) | 12 of 12 files passed, 305 of 305 tests passed, 358 s |
| 2026-12-17 | Claude Code | `npx tsc --noEmit` in server and client, after the UI work | exit 0 for both |
| 2026-12-17 | Claude Code | client `vitest run`, after the UI work | 10 of 10 files passed, 75 of 75 tests passed. An earlier run under memory pressure had 2 timeouts that pass alone and on re-run |
| [YOU: date] | [YOU] | `npm run build` in client | [YOU] |
| [YOU: date] | [YOU] | three clean server runs in a row, as the checklist requires, on a normal machine | [YOU] |

Claude Code did not run `npm run build`, because it writes `client/dist`.

## 2. Smoke test against the live app

Start MongoDB, then `npm run dev` from the repo root. In a second terminal, from the repo root:

```
node scripts/smoke.mjs
```

It checks auth, cookie flags, validation, scheduler outcomes, the concurrency invariant, ownership, and the queue and stats shape. It exits non-zero on any failure and prints each failed check. Set `BASE_URL` to test another address (default `http://localhost:5000`).

Delete its throwaway users afterwards in Compass with the filter `{ email: /^smoke-/ }`. Their problems stay in the `problems` collection; delete them with `{ title: /^Smoke problem/ }`.

Claude Code ran it on 2026-12-17 against a temporary server on port 5055 with a throwaway database (`revisit_smoke_tmp`, dropped afterwards): 109 checks passed, 0 failed. Run it yourself against your normal setup and record the result.

Result: [YOU: date, number passed, number failed]

## 3. Secrets and repo hygiene

```
git ls-files | findstr /i "\.env"
git grep -n -i -E "JWT_SECRET|MONGO.*://.*:.*@|password\s*[:=]" -- . ":!docs" ":!*.test.ts" ":!*.md"
git log --all -p -S"JWT_SECRET=" --oneline -- . | findstr /v "example"
git status --short
```

Expected: only `server/.env.example` is tracked, no real secret anywhere in history, `.env` ignored, a clean tree.

Claude Code ran these on 2026-12-17:
- Only `server/.env.example` is tracked. Its `JWT_SECRET` is the placeholder `change-me`.
- The grep hits are code that reads `JWT_SECRET`, password field names and test fixtures (`test-secret-longer-than-sixteen`, `Passw0rd!x`). No real credential.
- The history search only finds the `change-me` placeholder.
- The tree was not clean: `server/package.json` and `server/package-lock.json` were modified, and `Revisit-Claude-Code-Handoff.md` and three server test files (`attemptsConflict.test.ts`, `queueTimezone.test.ts`, `statsRoutes.test.ts`) were untracked. This is the user's work to commit. Re-run `git status --short` before submitting.

## 4. Fresh-clone test

Run this yourself. The README setup section must work exactly as written.

```
git clone <repo-url> revisit-fresh
cd revisit-fresh
```

Then follow only the README setup section. Record every step that needed knowledge the README does not give, and fix the README.

Result: [YOU: date, steps that failed, what you changed]

## 5. Manual UI checklist

Not yet verified by anyone. Tick each item after you do it.

- [ ] Edit a problem (change title, topics, difficulty) and see the list update.
- [ ] Delete a problem: the confirmation appears, Cancel keeps it, Confirm removes it and goes back to the list.
- [ ] Log attempt: an empty time shows a friendly message, not raw validation text.
- [ ] 409 path: open the same problem in two tabs, log an attempt in one, then in the other. The dialog must stay open with the typed values and show "Problem changed".
- [ ] Filters (topic, difficulty, platform), title search and pagination work, and survive a page refresh through the URL.
- [ ] Add problem with the "Log a first attempt now" box ticked: the schedule appears on the detail page.
- [ ] Register in a second browser profile: no data from the first user is visible.
- [ ] Refresh on every page while logged in: stays logged in. Open `/problems` logged out: redirects to `/login`.
- [ ] Narrow window (about 400 px wide): nothing overflows or becomes unusable.
- [ ] Keyboard only: tab to every control, Enter submits forms, Escape closes the dialog.
- [ ] Dashboard with a brand-new account shows sensible empty states.

## 6. Mutation checks

Run on 2026-12-17. The results are below.

### Mutation results (run with Claude Code on 2026-12-17, not with Code0)

Method: before each change, `git diff | sha256sum` was recorded (start 12 characters: `050067319579`), the target file was copied to a folder outside the repo, one line was changed, only the relevant test files were run, and the file was copied back. The hash was compared after every restore and matched each time, and again at the end. `git checkout` and `git restore` were not used. The runs were scripted, with the mutation list from the task.

| Mutation | Change made, file | Failing tests | Restored (hash matches) |
|---|---|---|---|
| a | Ease floor 1.3 to 1.2, `server/src/services/scheduler.ts` | 1 failed: ease floor at 1.3 (ninth consecutive qu… | yes |
| b | Interval rounding +50 to +0, `server/src/services/scheduler.ts` | 1 failed: rounding half up: 10 x 2.45 = 24.5 beco… | yes |
| c | On-due-day review becomes extra practice (>= to >), `server/src/services/scheduler.ts` | 8 failed: B: second consecutive pass, reviewed on…; C: third pass multiplies by the ease fr…; and 6 more | yes |
| d | Remove version from attempt update filter, `server/src/services/problems.ts` | 6 failed: answers 409 with the CONFLICT envelope 'Problem changed, retry'; appends nothing for the request that lost: only the other change is stored; and 4 more | yes |
| e | Scheduler uses UTC instead of user timezone, `server/src/services/scheduler.ts` | 24 failed: A: first attempt, solved alone, confide…; B: second consecutive pass, reviewed on…; and 22 more | yes |
| f | Remove userId filter from topic stats query, `server/src/services/stats.ts` | 4 failed: user A: per-topic numbers; user B: per-topic numbers; and 2 more | yes |
| g | Daily attempt counts use UTC, `server/src/services/stats.ts` | 5 failed: counts the 7th, 8th and 9th as a current streak of 3; counts the 7th, 8th and 9th as a longest streak of 3; and 3 more | yes |
| h | Queue boundary $lt to $lte, `server/src/services/stats.ts` | 4 failed: keeps a problem due at 23:30 local in today's queue, 25 hours after the day began; leaves a problem due exactly at local midnight of the next day out of the queue; and 2 more | yes |
| i | Topic mastery uses first attempt, not most recent, `server/src/services/stats.ts` | 1 failed: user A: per-topic numbers | yes |
| j | enoughData threshold 3 to 2, `server/src/services/stats.ts` | 1 failed: user A: per-topic numbers | yes |
| k | Remove ease tie-break from queue sort, `server/src/services/stats.ts` | 2 failed: user A: items, order and daysOverdue; breaks a nextReviewAt tie by lower ease first (P7 ease 1.9 before P3 ease 2.5) | yes |
| l | 404 becomes 403 for another user's problem, `server/src/errors.ts` | 10 failed: returns 404 NOT_FOUND for an unknown route; returns 404 for a problem that does not exist and 400 for a malformed id; and 8 more | yes |
| m | PATCH stops rejecting unknown fields, `server/src/schemas/problems.ts` | 11 failed: rejects the unknown or non-writable field bogus; rejects the unknown or non-writable field attempts; and 9 more | yes |
| n | Register response includes passwordHash, `server/src/services/auth.ts` | 3 failed: creates the user and returns id, email and timezone; returns the current user for a valid cookie; and 1 more | yes |
| o | Client: hide 409 message in attempt dialog, `client/src/components/LogAttemptDialog.tsx` | 1 failed: on a 409 keeps the dialog open with the typed values and says to try again; a second submit works | yes |
| p | Client: queue renders without daysOverdue, `client/src/components/QueueList.tsx` | 1 failed: lists the queue with a link to each problem and how overdue it is | yes |
| q | Client: remove field-level error mapping, `client/src/api/http.ts` | 4 failed: toFormErrors keeps only messages for the form's fields, else a form-level message; shows server validation messages under the matching fields; and 2 more | yes |

All 17 mutations were caught by at least one test.

### Test gaps

None found. No mutation survived. Two caveats: these 17 changes are a sample, not proof that no gap exists; and each mutation was run only against the test files named in the script, not the whole suite.

## 7. Findings from the read-only checks (2026-12-17)

1. Secrets checks: see section 3. No findings.
2. `git ls-files` against the layout in `docs/SPEC.md`: the spec layout is a sketch. The repo also has `.code0/tasks/`, `scripts/` (new), `server/src/errors.ts`, `services/auth.ts`, `services/clock.ts`, `controllers/auth.ts`, `controllers/problems.ts`, `controllers/stats.ts`, `routes/queue.ts`, `routes/stats.ts`, and several client folders and files not named in the spec. None conflicts with the spec. `docs/VERIFICATION.md` and `docs/SUBMISSION_CHECKLIST.md` are also new.
3. `docs/SPEC.md` against the code: every route in the spec exists, and no route exists that the spec does not list. Specific points that matched: cookie flags, bcrypt cost 12, 7 day expiry, error codes, `pageSize` and `page` limits (400), strict attempt and PATCH schemas, `attemptedProblems` in the topics response, queue and stats fields. Two small differences: the spec says Node 20, but `server/package.json` requires Node 20.6 or newer (`engines`), because the dev script uses `--env-file`; and `docs/DECISIONS.md` used to say problems could be entered "by CSV", which no code supports. That line is fixed.
4. `server/.env.example` lists `PORT`, `MONGODB_URI`, `JWT_SECRET` and `NODE_ENV`. These are the four variables `server/src/config/env.ts` reads. The only `process.env` use is the default argument of `loadConfig`. Nothing is missing.
5. README setup steps against the scripts: they match. See the notes at the end of the README task in the final summary.
