---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# Every check measures the code as it really runs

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
  the mutation stages (`tests/mutation.md`) are the proof: a mutant on a changed line that no test kills fails the gate.
- **A run reaches the end and reports everything.** No test runner stops at the first failure (no `bail`, no `-x`,
  no `&&` between a test run and the check after it); the gate runs every stage whatever failed before
  (`scripts/quality.sh`) and its summary and `.quality-reports/report.json` name every red stage, so one bug never
  hides five.
- **A floor is met by tests that can fail, never by bending the floor or the test.** When a floor cannot be met
  honestly, the reason is stated where the floor lives and the owner decides; the gate is not weakened on the side.
