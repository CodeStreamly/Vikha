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
- **The lines a change touches are mutated after it is out**, in a run of their own while nobody waits for the machine;
  no push, gate or release waits for it: the stages `web:mutation-changed`, `domain:mutation-changed` and
  `server:mutation-changed` of `scripts/quality.sh`, by name (`scripts/checks/mutation_changed.py`). Stryker goes over
  every line added or edited, and every new file, piece by piece: the tests the change touches first, then all the others
  on what still lives. One mutant that survives every test, or that none runs, fails that run, named with its file and line.
- **What a run finds is one card**, its places listed, before the next run starts: that one tells them no more. Each is
  a missing test; a real defect among them is a card of its own (`agents/defects.md`).
- **It begins where its last whole run ended**: each Stryker config keeps the commit it came to
  (`scripts/checks/mutation_kept.py`), which only such a stage moves, once it looked at every line up to a commit of
  `main`. By hand `--since <commit>` begins elsewhere, and `--strict` takes the files about sign-in, rights and money
  alone; neither moves it. How much still waits: `.venv/bin/python scripts/checks/mutation_waits.py`.
- **Started again after a stop or a red end, such a run does only what is not done**: a source file that changed, and
  what a changed test had caught (on the page, whose runner names no tests, any change does all of it anew). Started
  with no other stage beside it, it lets another long run that waits go between its pieces.
- **How often**: what went out in a day has one run, at its end or whenever the machine is free. No package is broken
  whole in one go: the server would take about two days. An ordinary file is broken only where it changes; one about
  sign-in, rights or money also whole (`--whole`), held to a floor of its own
  (`security/sign-in-and-rights-are-proved.md`): a third of them in each bug week, so that each has its turn once a
  quarter (VH-979). A surviving mutant is a missing test, or an equivalent one recorded with its reason.
