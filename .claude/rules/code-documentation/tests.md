---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# A test file has one header block and no other comment

- **One header block per file**, before the first import, saying what the file pins down. No other comment before
  the first statement.
- **Nothing inside a test.** No comment of any kind in the function a `test()` runs: the test name is the spec. What
  a comment would explain goes into the name, or into the header when every test of the file shares it.
- **Fixtures and helpers** a test file exports (`test/fixtures.ts`) are documented like source exports.
- **Every test asserts** (`assert`, `assert.*`, `t.assert.*`, or a helper named `assert*`/`expect*`), and an
  expected value is stated, never folded from the input the code under test received (`items.map(...)` on the
  expected side of `assert.deepEqual(double(items), ...)`).

```ts
void test('the plan is asked for at once, and nothing is drawn before the settings are in', async () => {
  ...
  assert.deepEqual(events, ['plan asked']);
```

```ts
void test('starts the page', async () => {
  ...
  assert.deepEqual(events, ['plan asked']); // nothing drawn before the settings  <- refused: say it in the name
```
