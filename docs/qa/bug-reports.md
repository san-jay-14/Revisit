# Bug reports

Only real failures go here. Each bug needs evidence. Do not add a bug that you have not seen.

## Template

| Field | Value |
|---|---|
| ID | BUG-NN |
| Title | |
| Severity | |
| Priority | |
| Environment | OS, VS Code version, Code0 version |
| Steps to reproduce | |
| Expected | |
| Actual | |
| Evidence | screenshot or log file name |
| Frequency | |
| Workaround | |
| Status | |
| Retest result and date | |

## BUG-01 Misleading sign-in error when the `claude` command is not logged in

| Field | Value |
|---|---|
| ID | BUG-01 |
| Title | Sign-in error says the OAuth session expired when the separate `claude` command is not logged in |
| Severity | [YOU] |
| Priority | [YOU] |
| Environment | [YOU: OS, VS Code version, Code0 version] |
| Steps to reproduce | [YOU: exact steps. Known from the finding: the `claude` command was not logged in, then Code0 was used.] |
| Expected | An error that says the `claude` command needs to be logged in |
| Actual | "Failed to authenticate: OAuth session expired and could not be refreshed". The fix was to run `claude`, then `/login`, then reload VS Code. |
| Evidence | [YOU: screenshot file]. Observed about 01:16 IST on 15 Dec 2026. |
| Frequency | [YOU] |
| Workaround | Run `claude`, run `/login`, reload VS Code |
| Status | Open |
| Retest result and date | [YOU] |

Related test case: TC-03.

## BUG-02 Monthly usage limit reached during the assessment (shell)

| Field | Value |
|---|---|
| ID | BUG-02 |
| Title | [YOU: what was wrong. The limit itself may be intended; the bug may be the message, the timing or the lack of warning.] |
| Severity | [YOU] |
| Priority | [YOU] |
| Environment | [YOU] |
| Steps to reproduce | [YOU] |
| Expected | [YOU] |
| Actual | [YOU: the exact message and the time] |
| Evidence | [YOU: screenshot file] |
| Frequency | [YOU] |
| Workaround | [YOU] |
| Status | [YOU] |
| Retest result and date | [YOU] |

Related test case: TC-30. Related finding: F2 in `docs/CODE0_LOG.md`.
