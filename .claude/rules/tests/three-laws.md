---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# A test follows the architecture, tests behaviour and stays independent

1. **A test follows the architecture.** A test that is hard to write means the code is in the wrong layer; move the
   code, do not bend the test.
2. **A test finds bad code.** It fails on the defect it names. A test that cannot fail proves nothing.
3. **A test is never adjusted to hide a problem.** A red test on bad code stays red until the code is fixed, or is
   marked with the card of its bug (`tests/known-bugs.md`); only a test that asserts the wrong thing is corrected.
