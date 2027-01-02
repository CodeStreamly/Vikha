---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# Every file is covered to its floor

Every file at least **90 %** of its lines, statements, functions and branches; every file of a `domain/` folder (the
server's, the page's, `packages/domain`) at **100 %**, since pure rules have no reason to go unrun; every file about
sign-in, rights and money at **100 %** too, each by itself (`security/sign-in-and-rights-are-proved.md` says which). The
total of a package is held at 90 % too, and 100 % elsewhere is not a goal: the uncovered rest is wiring, a browser or
process edge, and its proof is a test that can fail, not a number. The floors live once, in
`apps/gantt/web/lint/coverage.json`, read by the server's and the shared domain's `vitest.config.ts`
(`thresholds.perFile`) and by the page's
`lint/coverage.ts` (Node's runner holds coverage only in total, so this check reads each file of the LCOV report;
`--test-coverage-include-all` puts a file no test loads into it at zero); `server/test/architecture/coverage.test.ts`
pins the numbers, that every package reads them and that the page's run lists every file. A file under its floor fails the package's test stage until its tests are written. Every one of these
files is a guard (`scripts/checks/guarded.py` → `GUARDS`): an agent's edit to the floors, the configs, the check or
the test that pins them asks the owner first.

The numbers follow what is written about code an agent writes: 85-90 % for it against 70-80 % for
code people write, 95-98 % where money and rights live, and 90 % per file in the MCP servers' own repository; every
source adds that coverage written by the same agent as the code is easy to inflate, which is why a changed line is
also mutated (`tests/mutation.md`) and why a test that cannot fail is refused (`tests/every-assertion-can-fail.md`).

A file short of its branches though each has a test: V8 miscounts what follows a choice that waits in one arm only
(`const x = is ? a : await b()`). The wait goes around the choice: `const x = await (is ? a : b())`.
