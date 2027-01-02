---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# A test that guards a line fails when that line is broken

- A test that claims to guard a behaviour is proven once by hand: break the line it names, run it, see it fail,
  restore the line (copy the file first into `_to_delete/` of the same working copy, never into a shared temporary
  folder, and write the copy back; never `git checkout` a file with other changes).
- **The lines a change touches are mutated in a run of their own, never in the gate**, before the push and before the
  gate: it starts when the change is handed over, beside the review, and is repeated for the lines changed since: the
  stages `web:mutation-changed`, `domain:mutation-changed` and `server:mutation-changed` of `scripts/quality.sh`, by name
  (`scripts/checks/mutation_changed.py`). Stryker goes over every line added or edited, and every new file, piece by
  piece: the tests the change touches first, then all the others on what still lives. One mutant that survives every
  test, or that none runs, fails that run, named with its file and line.
- **It begins where its last green run ended**, so lines that are on `main` already have their turn too: each Stryker
  config keeps the commit it came to (`scripts/checks/mutation_kept.py`), which only such a stage moves, ended green on
  a commit of `main`. By hand `--since <commit>` begins elsewhere, and `--strict` takes the files about sign-in, rights
  and money alone; neither moves it.
- **How much still waits**: `.venv/bin/python scripts/checks/mutation_waits.py`. While that is more than 6 hours, git's
  `commit-msg` hook refuses a `feat`; every other type goes through.
- **Started again after a stop or a red end, such a run does only what is not done**: a source file that changed, and
  what a changed test had caught (on the page, whose runner names no tests, any change does all of it anew). Started
  with no other stage beside it, it lets another long run that waits go between its pieces.
- **A file about sign-in, rights or money is mutated whole** by the same script with `--whole`, and held to a floor of
  its own (`security/sign-in-and-rights-are-proved.md`).
- The full mutation stages (`bash scripts/quality.sh --mutation`) run when a task changes logic: rules, money, dates,
  rights. A surviving mutant is a missing test, or an equivalent mutant recorded with its reason.
