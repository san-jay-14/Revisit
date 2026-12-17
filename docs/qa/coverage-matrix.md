# Coverage matrix (draft)

Rows are feature areas. Columns are test types. Each cell lists the test case IDs from `test-cases.md` that cover it, or `GAP`. The assignment is a design judgment; fix it if a case turns out to test something else.

| Area | Functional | Negative | Boundary | Usability | Performance | Security | Compatibility |
|---|---|---|---|---|---|---|---|
| Install and auth | TC-02 | TC-03, TC-04 | GAP | TC-03 | GAP | TC-05 | TC-01 |
| Indexing | TC-06, TC-10 | TC-08 | TC-07, TC-09 | GAP | TC-09 | GAP | GAP |
| Chat | TC-11, TC-13 | TC-12, TC-15 | TC-14 | TC-15 | TC-14 | GAP | GAP |
| Agents | TC-16, TC-17, TC-18, TC-19 | TC-20 | TC-20 | GAP | GAP | TC-17 | GAP |
| Code Graph | TC-21 | TC-22 | GAP | GAP | GAP | GAP | GAP |
| Plans and tasks | TC-23 | TC-24 | GAP | TC-24 | GAP | GAP | GAP |
| Modes | TC-25, TC-26, TC-27 | GAP | GAP | TC-25 | GAP | TC-26 | GAP |
| Safety | GAP | TC-28 | GAP | GAP | GAP | TC-28, TC-29 | GAP |
| Limits | GAP | TC-30 | TC-30 | TC-30 | GAP | GAP | GAP |
| Edge (cross-area) | GAP | TC-34 | GAP | GAP | TC-35 | GAP | TC-31, TC-32, TC-33 |

## Not covered and why

Every `GAP` above is a real hole in this draft. The main ones, with a reason that holds until you decide otherwise:

- Performance for indexing and chat beyond TC-09, TC-14 and TC-35: no measurement method is defined yet. [YOU: decide what to time and how.]
- Security for Code Graph, Plans and Limits: no realistic attack was identified for these areas.
- Compatibility beyond Windows paths, non-ASCII names and two windows: only one OS and one VS Code version are assumed to be available. [YOU: confirm.]
- Usability for Indexing and Agents: needs a second person to judge. [YOU: add a case if you can get one.]

Add cases for the gaps you care about, or move a row here with your own reason.
