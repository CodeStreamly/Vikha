---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# A test is named as a sentence of what happens

- A Python test file: `test_<module>.py`; a test: `test_<what_happens>` written as a sentence
  (`test_a_receipt_after_the_due_date_is_late`).
- A TypeScript test file: `<file>.test.ts`; a test name is a sentence about behaviour, not a method name.
- A fixture factory: `make_<thing>()` / `makeThing()`; a fake: `Fake<Port>`; a recorded response:
  `tests/fixtures/<source>_<what>.json`.
