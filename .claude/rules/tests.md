---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# Tests

How a test is written, where it lives and what makes it trustworthy. Comments and doc blocks in tests:
`code-documentation.md`. Names of test files, fixtures and doubles: `naming.md` §Tests. The tiers, random order and
the floors are in `architecture.md` §Tests; this file does not restate them.

## Strict, and true

Every rule here is held as strictly as a check can hold it, and every check measures the code as it really runs.
Strictness that the real code cannot meet honestly is not strictness: it breeds tests that pretend.

- **A test never pins a bug.** The expected value comes from the rule the code must follow (the task, the domain,
  the docs), never from what the code returns today. When the code's answer looks wrong, the test asserts the right
  answer and stays red until the code is fixed, or the defect is marked at the spot (`@knownIssue`) and becomes a
  task; never "expected = what it printed".
- **A test runs the code as it runs in use.** Inputs a caller can really send, states the system can really reach.
  A branch no real input reaches is removed from the code, not reached with a forged input; a fake stands in only
  for what is outside (a port), never for the code under test.
- **A test checks Vikha's code, never itself.** It runs the package's own code (`src/`, on the page also `lint/` and
  `vendor/`) and asserts what that code does; a test that checks its own helpers, a copy of the rule or a value it
  built itself proves nothing and passes over any bug. dependency-cruiser's `required` rule `test-runs-product-code`
  (`web/lint/depcruise.json` → `tests`, every package) fails a test file that reaches none of that code; the files it
  holds apart are named there with the reason. A type-only import counts as reaching it, so the rule is the floor and
  the mutation stages (below) are the proof: a mutant on a changed line that no test kills fails the gate.
- **A run reaches the end and reports everything.** No test runner stops at the first failure (no `bail`, no `-x`,
  no `&&` between a test run and the check after it); the gate runs every stage whatever failed before
  (`scripts/quality.sh`) and its summary and `.quality-reports/report.json` name every red stage, so one bug never
  hides five.
- **A floor is met by tests that can fail, never by bending the floor or the test.** When a floor cannot be met
  honestly, the reason is stated where the floor lives and the owner decides; the gate is not weakened on the side.

## Three laws

1. **A test follows the architecture.** A test that is hard to write means the code is in the wrong layer; move the
   code, do not bend the test.
2. **A test finds bad code.** It fails on the defect it names. A test that cannot fail proves nothing.
3. **A test is never adjusted to hide a problem.** A red test on bad code stays red until the code is fixed; only a
   test that asserts the wrong thing is corrected.

## Every assertion can fail

- Assert the exact value the input and the rule give: `assert x == 42`, `assert.equal(x, 42)`,
  `assert.deepEqual(plan, expected)`, `pytest.raises(ValueError, match="...")`, `assert.throws(fn, /message/)`.
- **The expected value is written out, never computed** the way the code computes it. A test that sums the input to
  get the expected total repeats the bug it should catch (`no-computed-expectation` on the page).
- `isinstance`, `typeof`, `len(x) > 0` and `assert x` alone prove only a shape. Allowed only as the guard right
  before the comparison that matters.
- **Assert the outcome, not the mechanics.** What came out, what was stored, what the page shows; never only which
  argument reached a fake. A value with a sign or a direction (money in or out, a receipt added or deleted) is
  asserted through the rule that gives it meaning.
- **ESLint refuses a test that cannot fail**, in every TypeScript test (the page, the server, the shared domain):
  a focused, skipped, placeholder or conditional test (`vikha/no-skipped-test`); an assertion under a branch, a loop
  or a per-item callback (`vikha/no-conditional-assertion`: collect the values, assert once); two tests with one title
  (`vikha/no-duplicate-title`); a test whose only assertions check truthiness or a snapshot
  (`vikha/no-weak-assertion`); a fixed wait (`vikha/no-fixed-delay`: await the event or pass a fake clock); an
  un-awaited `assert.rejects` (`@typescript-eslint/no-floating-promises`). They are our own rules, not
  `@vitest/eslint-plugin`'s: the tests assert with `node:assert`, and the page runs `node --test`.

## Test first (TDD)

Every new behaviour and every fix starts with its test: write it, run it and see it fail for the reason it names, then
write the code until it passes, then tidy with the tests green. A test written after the code is proven the same way
before the change is called done: break the line it guards, see it fail, restore the line (Mutation, below).

A fixed defect leaves a test that fails on the old code (confirmation) and stays as a regression test; a fix to a
state also tests the way back out of it. The full steps: `workflow.md` → Checking a fix.

## Test data

**Change an entity, update one fixture, every test still works.**

| Need                  | Use                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a valid object        | a factory `make<Thing>()` in the tier's fixtures (`server/test/factories.ts`, `web/test/fixtures.ts`) with valid, minimal defaults and `Partial` overrides |
| data read from a file | `tests/fixtures/*.json`, `*.toml`: the shape an adapter really receives                                                                                    |
| a fake for a port     | a typed fake that satisfies the port (Protocol in Python, the interface in TypeScript); no casts                                                           |

- A factory returns a fresh object on each call; nothing built at import time is shared between tests.
- Every factory is pinned by a smoke test (`server/test/smoke/factories.test.ts`, `web/test/unit/fixtures.test.ts`):
  its defaults written out, a fresh object per call, an override that changes only its field, and a shape read from
  outside passing the parser the real answers pass.
- **ESLint refuses test data written in a test** (`vikha/no-inline-test-data`, every TypeScript test): an object of
  five or more fields, and a string with an email or a UUID, belong in a factory (a function named `make*`,
  `create*`, `build*` or `fake*`), in what a test passes to one, or in an assertion's call as the expected value.
  The repository checks' Python tests are not held by it: their data comes from `tests/fixtures/` and the fakes.
- A test overrides only the fields it asserts on.
- **Every name, company, email and amount is invented** (`Acme`, `dev-1`, `dana@acme.example`). Never a real
  person, client or figure from the owner's work, not even renamed (`workflow.md` §Never).
- Dates are fixed in the test (`date(2026, 12, 7)`); the clock is a port and a test passes a fixed one. A test
  never depends on today, the time zone of the machine or the network.

## By layer

| Layer          | Test shape                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| domain         | pure inputs and outputs; a rule "for every X" gets a table of cases (`pytest.mark.parametrize`, a loop of `test()` over a table) |
| application    | through the use case, with every port a typed fake                                                                               |
| infrastructure | the adapter against a recorded response (`tests/fixtures`) or a throwaway PostgreSQL; never the real Jira, Google or NBU         |
| interface      | HTTP in, JSON out, with the use cases faked                                                                                      |
| architecture   | one file per invariant, red when the source breaks it                                                                            |

**Property tests** stand beside the table where a rule must hold for every input (money never losing a minor unit or
its sign, days across month ends and leap days, every payment placed exactly once; rights when they come with #11):
`test.prop` from `@fast-check/vitest`, in `<module>Properties.test.ts`. The seed is set for each test file
(`packages/domain/test/properties.ts`, a `setupFiles` of the server's and the shared domain's configs): fixed in a
mutation run, else `VIKHA_PROPERTY_SEED` or a fresh one, printed; a failure names it and its shrunk counterexample.
A property test is proven like any other: break the rule, see it fail.

**An integration test cleans up after itself**: a throwaway database, a temporary folder (`tmp_path`), nothing left
in the owner's data.

## Coverage

Every file at least **90 %** of its lines, statements, functions and branches; every file of a `domain/` folder (the
server's, the page's, `packages/domain`) at **100 %**, since pure rules have no reason to go unrun. The total of a
package is held at 90 % too, and 100 % elsewhere is not a goal: the uncovered rest is wiring, a browser or process
edge, and its proof is a test that can fail, not a number. The floors live once, in `apps/gantt/web/lint/coverage.json`,
read by the server's and the shared domain's `vitest.config.ts` (`thresholds.perFile`) and by the page's
`lint/coverage.ts` (Node's runner holds coverage only in total, so this check reads each file of the LCOV report;
`--test-coverage-include-all` puts a file no test loads into it at zero); `server/test/architecture/coverage.test.ts`
pins both numbers, that every package reads them and that the page's run lists every file. A file under its floor fails the package's test stage until its tests are written. Every one of these
files is a guard (`scripts/checks/guarded.py` → `GUARDS`): an agent's edit to the floors, the configs, the check or
the test that pins them asks the owner first.

The numbers follow what is written about code an agent writes: 85-90 % for it against 70-80 % for
code people write, 95-98 % where money and rights live, and 90 % per file in the MCP servers' own repository; every
source adds that coverage written by the same agent as the code is easy to inflate, which is why a changed line is
also mutated (below) and why a test that cannot fail is refused (above).

## Mutation

- A test that claims to guard a behaviour is proven once by hand: break the line it names, run it, see it fail,
  restore the line (copy the file first and write the copy back; never `git checkout` a file with other changes).
- **Every gate mutates the lines a change touches** (`*:mutation-changed`, `scripts/checks/mutation_changed.py`):
  Stryker on what the change adds or edits since `origin/main` and on every new file, incremental where the test
  runner names its tests (Vitest; the page's `command` runner runs every changed mutant again, since Stryker cannot see
  a changed test there); one surviving mutant, or one no test runs, fails the stage, named with its file and line.
- The full mutation stages (`bash scripts/quality.sh --mutation`) run when a task changes logic: rules, money, dates,
  rights. A surviving mutant is a missing test, or an equivalent mutant recorded with its reason.

## Red flags

| Smell                                                          | Means                             |
| -------------------------------------------------------------- | --------------------------------- |
| an inline object with five or more fields instead of a factory | the fixture is bypassed (refused) |
| the same data copied into several test files                   | a missing factory                 |
| a test that breaks when an entity gains a field                | a hard-coded shape                |
| ten fakes, or setup longer than the test                       | the code under test does too much |
| a unit test that needs a database or the network               | logic sits in the wrong layer     |
| a test that only checks a fake was called                      | the outcome is not asserted       |
| `sleep`, a retry or a timeout to make a test pass              | a race in the code or the test    |
