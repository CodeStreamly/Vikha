---
name: check-a-fix
description: Check a fix or a change to existing behaviour in Vikha before calling it done - impact analysis, the test first, the way back, the neighbours, the edges, the same mistake elsewhere, seen in the app. Use for every bug fix and every change to how something already works.
---

# Checking a fix

From software testing practice (ISTQB Certified Tester Foundation Level v4.0: impact analysis, confirmation and
regression testing, state transition, boundary value and equivalence partitioning, error guessing, test levels). A fix
that makes the reported case work and breaks the one next to it is not a fix.

1. **What it reaches (impact analysis), before the change.** The changed function's callers and the use cases above
   it, the other states of the same thing, the page parts and routes that show it, the data it reads and writes, and
   the action that undoes it. Ask the local code graph (`graphify affected "<name>"` for what a change reaches,
   `graphify query "<question>"`, `graphify path "<A>" "<B>"`), then grep for what it cannot see (strings, config);
   write the list in the session task list. The graph lives in `graphify-out/` (git ignores it) and is rebuilt from
   the code, with no AI and no limit, by `GRAPHIFY_MAX_WORKERS=1 graphify update .` (one process: the sandbox refuses
   the semaphores a pool needs); rebuild it before asking when the code moved since. Graphify's cloud index of the
   repository is partial and stale on its free plan: the local graph is the one asked.
2. **The test first (confirmation).** A test at the lowest level that can see the defect (domain, then application,
   then interface, then the page: `architecture/tests.md`) fails on the old code, then passes on the fix. It stays as
   the regression test, named for the behaviour, not the bug number. A bug that was marked has its test already: its
   mark is taken off first (`.claude/rules/tests/known-bugs.md`).
3. **The same mistake elsewhere (error guessing), before the fix.** Search for the same pattern near it and in other
   places: each one found gets its own failing test, then all are fixed together; one left for later becomes a task.
4. **The way back (state transitions).** Every state the fix touches is entered and left again: collapse and expand,
   open and close, add and remove, sign in and out, a setting on and off. The control that leads out of a state stays
   visible and works in that state. A rule with states gets a table test of its transitions, including the ones that
   must be refused.
5. **The neighbours (regression).** Each place from step 1 still does what it did: its existing tests, and on the
   page the controls beside the changed one keep their place, size and action.
6. **The edges (boundary values, equivalence classes).** Empty, one, many; the first and last day, a month's end, a
   leap day, time zones; zero, a negative amount, the largest one; the longest name; a person without the right; the
   narrowest and widest screen, both themes and languages.
7. **Seen where it shows.** A fix that shows on the page is checked in the running app (Done means, 1): the fixed case
   and the way back, with a screenshot of each.
