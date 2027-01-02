---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# Every new behaviour and every fix starts with its failing test

Every new behaviour and every fix starts with its test: write it, run it and see it fail for the reason it names, then
write the code until it passes, then tidy with the tests green. A test written after the code is proven the same way
before the change is called done: break the line it guards, see it fail, restore the line (`tests/mutation.md`).

A bug that was marked starts with its mark taken off: the test is seen red, then the code is mended
(`tests/known-bugs.md`). A fixed defect leaves a test that fails on the old code (confirmation) and stays as a
regression test; a fix to a state also tests the way back out of it. The full steps:
`.claude/skills/check-a-fix/SKILL.md`.
