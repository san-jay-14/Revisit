# PRD: Clear sign-in errors when the `claude` command is the problem

Status: draft. The topic is the only real observation so far (finding F1). Keep it only if you choose it as your strongest proposal. Otherwise replace the topic and keep the structure.

## Overview

Code0 shows "Failed to authenticate: OAuth session expired and could not be refreshed" when the separate `claude` command is not logged in. This PRD proposes sign-in errors that name the real cause and give the steps to fix it.

## Problem and evidence

- What happened: the `claude` command was not logged in, and Code0 reported an expired OAuth session. The fix was to run `claude`, type `/login`, and reload VS Code. Observed about 01:16 IST on 15 Dec 2026. Evidence: [YOU: screenshot file].
- Why it matters: the message sends the user to the wrong place. [YOU: how much time it cost you, if you measured it.]
- Related: test cases TC-03 and TC-04, bug BUG-01.
- [YOU: any further evidence from `exploration-log.md`.]

## Goals

1. A user whose `claude` command is logged out sees a message that names `claude` and gives the fix.
2. A user whose `claude` command is missing sees a different message that says so.
3. The original error text is still available for support.

## Non-goals

- Changing how authentication works.
- Changing usage limits or their messages (a separate proposal, finding F2).
- Fixing the login automatically.

## Users and scenarios

| User | Scenario |
|---|---|
| New user | Installs Code0, never logged in to `claude`, tries to sign in |
| Returning user | `claude` login lapsed since last session, opens VS Code, tries to use Code0 |
| User without the command | Installed Code0 on a machine where `claude` is not on PATH |

[YOU: replace with the users you actually observed or can name.]

## Requirements

1. When Code0 can tell that the `claude` command is not logged in, the error text must say that the `claude` command needs a login.
2. That error must list the steps: run `claude`, type `/login`, reload VS Code.
3. When the `claude` command is not found, the error must say it was not found and how to install it, and must not mention OAuth.
4. The old message must not be shown for either case.
5. The original error text must be reachable from the new error, for support.
6. After the user follows the steps and reloads, sign-in must work with no extra action.
7. The error must be readable with the keyboard alone and by a screen reader.

Each requirement maps to a test: requirements 1 to 4 to TC-03 and TC-04, requirement 6 to TC-02, requirement 5 and 7 to a new case that you add.

## User flow

```mermaid
flowchart TD
    A[User opens Code0 and signs in] --> B{Is the claude command found?}
    B -- No --> C[Show: claude not found, install steps]
    B -- Yes --> D{Is claude logged in?}
    D -- No --> E[Show: claude is not logged in, 3 steps]
    D -- Yes --> F[Sign-in continues]
    C --> G[User installs claude and reloads]
    E --> H[User runs claude, types /login, reloads]
    G --> A
    H --> A
    F --> I[Chat is ready]
```

## Wireframes

Low fidelity, grey boxes only.

Today:

![Sign-in error today](wireframes/sign-in-error-current.svg)

Proposed, `claude` logged out:

![Sign-in error, claude logged out](wireframes/sign-in-error-proposed.svg)

Proposed, `claude` not found:

![Sign-in error, claude not found](wireframes/sign-in-no-claude.svg)

## Edge cases

- `claude` is installed but its login state cannot be read.
- `claude` is logged in, but the login has expired for real. This is the case the old message was written for, and it needs its own wording.
- The user is offline.
- Two VS Code windows open at once.
- [YOU: add any edge case you hit.]

## Metrics

Success is a behaviour, not a number: in a repeat of TC-03, the first error the user sees names the `claude` command. [YOU: if you want a numeric metric, say how it would be measured before you write a target.]

## Rollout

[YOU: your proposal, for example ship behind the next release and re-run TC-03 and TC-04.]

## Open questions

- Can Code0 tell the difference between "not logged in" and "login expired" today? [YOU]
- Should the steps be copyable from the error? [YOU]
- Who owns the wording? [YOU]
