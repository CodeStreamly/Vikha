---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# Every assertion states an exact value and can fail

- Assert the exact value the input and the rule give: `assert x == 42`, `assert.equal(x, 42)`,
  `assert.deepEqual(plan, expected)`, `pytest.raises(ValueError, match="...")`, `assert.throws(fn, /message/)`.
- **The expected value is written out, never computed** the way the code computes it. A test that sums the input to
  get the expected total repeats the bug it should catch (`no-computed-expectation` on the page). An invented value is
  read from the object the test built (`payment.dueByContract`); that is not computing it.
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
