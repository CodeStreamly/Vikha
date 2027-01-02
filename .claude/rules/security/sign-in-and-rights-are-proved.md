---
paths:
  - 'apps/*/server/**'
  - 'apps/*/web/src/**'
  - 'apps/*/web/test/**'
  - 'packages/domain/**'
---

# Sign-in, rights and money are the best proved code of Vikha

Signing in, sessions, invitations, keys, what an AI client reaches, roles, what each person is sent; and on the server
payments, costs, receipts and rates.

- **Every line and every branch of each such file is run by a test**, each file by itself, no average of a folder
  (`strict` in `apps/gantt/web/lint/coverage.json`). A branch no real input reaches leaves the code.
- **Each such file is broken whole, not only on the lines a change touches**, and its tests must notice: every break in
  a `domain/` folder, at least 95 of 100 in any other file, each file by itself. On a changed line none is missed, as
  everywhere. Both are runs of their own after the change is out (`tests/mutation.md`), of
  `scripts/checks/mutation_changed.py`: `--whole` breaks the whole files, `--strict` takes them without the ordinary.
- **Before it is out, a session that did not write such a change reads it once** (`workflow/finish-before-starting.md`).
- **Which files**: whatever carries the tag `@security` (`code-documentation/tags.md`), and those the patterns in
  `apps/gantt/web/lint/mutation.json` name. A new file about who gets in, who may what or what is sent to whom gets
  the tag with its first line of code; one about money gets a name the patterns know.
- **None is left out on the server**: a file that asks what a person may do, or counts with money, and is on no list
  fails `apps/gantt/server/test/architecture/strictFiles.test.ts`, named with its line. One that decides nothing by it
  stands in `decidesNothing` of that `mutation.json` with the reason.
- **A refusal has a test of its own**: nobody signed in, a person without that right, a person of another workspace,
  an agent of either. The test fails when the check is taken out.
- **The server decides.** The page and the design only hide what would be refused; a test of the page proves nothing
  about a right.
- The floors go only up; lowering one, or taking a file out, asks the owner.
