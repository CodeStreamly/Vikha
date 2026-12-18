---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# A test that shows a red flag is rewritten

| Smell                                                          | Means                             |
| -------------------------------------------------------------- | --------------------------------- |
| an inline object with five or more fields instead of a factory | the fixture is bypassed (refused) |
| the same data copied into several test files                   | a missing factory                 |
| a test that breaks when an entity gains a field                | a hard-coded shape                |
| ten fakes, or setup longer than the test                       | the code under test does too much |
| a unit test that needs a database or the network               | logic sits in the wrong layer     |
| a test that only checks a fake was called                      | the outcome is not asserted       |
| `sleep`, a retry or a timeout to make a test pass              | a race in the code or the test    |
