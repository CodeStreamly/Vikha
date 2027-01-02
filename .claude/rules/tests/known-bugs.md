---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# The test of a known bug is marked with its card and holds nothing

A bug left for later (`agents/defects.md`) has its test at once: it states the right answer and is marked as expected to
fail. The run stays green while the bug is there and turns red the day it is gone, so no mark is forgotten.

```ts
/** @knownIssue defect - a task is not found by the key it had (VH-962) */
test.fails('a task is found by the key it had', () => {
```

| Where                                  | How                                                                |
| -------------------------------------- | ------------------------------------------------------------------ |
| the server, the shared domain (Vitest) | `test.fails(...)`                                                  |
| the page, the plugin (`node --test`)   | `test.expectFailure(...)`                                          |
| the repository checks (pytest)         | `# @knownIssue ...` and under it `@pytest.mark.xfail(strict=True)` |

- **The mark is one line**, right above the test: what is wrong and the card. All else is on the card.
- **Mending starts with the mark**: it and `.fails` go, the test is seen red, the code is mended, the card is closed.
- The stage `known-issues` fails a test expected to fail with no mark above it, and a mark whose card is closed. A
  skipped test stays refused: it proves nothing.
- A test that takes longer to write than the bug is worth is not written: the mark stands at the code alone.
- A bug in what a person may see or do gets neither.
