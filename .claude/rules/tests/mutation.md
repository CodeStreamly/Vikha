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
- **The lines a change touches are mutated in a run of their own, never in the gate**, before the push, while
  `origin/main` is still what the change is compared with: the stages `web:mutation-changed`,
  `domain:mutation-changed` and `server:mutation-changed` of `scripts/quality.sh`, by name
  (`scripts/checks/mutation_changed.py`). Stryker goes over what the change adds or edits since `origin/main` and every
  new file, incremental where the test runner names its tests (Vitest; the page's `command` runner runs every changed
  mutant again, since Stryker cannot see a changed test there); one surviving mutant, or one no test runs, fails that
  run, named with its file and line.
- **A file about sign-in or rights is mutated whole** by the same script with `--whole`, and held to a floor of its own
  (`security/sign-in-and-rights-are-proved.md`).
- The full mutation stages (`bash scripts/quality.sh --mutation`) run when a task changes logic: rules, money, dates,
  rights. A surviving mutant is a missing test, or an equivalent mutant recorded with its reason.
