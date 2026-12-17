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

**An integration test cleans up after itself**: a throwaway database, a temporary folder (`tmp_path`), nothing left
in the owner's data.

## Mutation

- A test that claims to guard a behaviour is proven once by hand: break the line it names, run it, see it fail,
  restore the line (copy the file first and write the copy back; never `git checkout` a file with other changes).
- The mutation stages (`bash scripts/quality.sh --mutation`) are run when a task changes logic: rules, money, dates,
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
