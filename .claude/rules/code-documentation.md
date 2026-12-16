---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# Comments in TypeScript: TSDoc only

Read this before writing any comment in the page (`apps/gantt/web`), its tests, its lint rules or the plugin
(`plugins/vikha-time`). ESLint holds all of it (`apps/gantt/web/lint/`: `docs.ts` says which rule applies where,
`rules/` are our own); when this file and the rules disagree, change both in one commit. Python is not covered here.

## The only comment is a TSDoc block

A `/** ... */` block, on the code it explains. No `//`, no plain `/* */`, anywhere: what one would say goes into the
block above the code, into a better name, or nowhere. Tooling lines pass: a shebang, the SPDX licence lines every
source file opens with (stage `licence-headers`), a `/// <reference>`. Never an
`eslint-disable` or any other ESLint directive: a finding is fixed, not silenced. Never `TODO`, `FIXME`, `XXX`,
`HACK`, `TBD`, `WIP`: known debt is a `@knownIssue` (below).

```ts
/** The official rate the form prefills, or null when there is none or the source did not answer. */
export async function officialRate(...)
```

```ts
// try the rate source first, fall back to null  <- refused: a line comment
```

## What a block says

The code as it is today, what its types cannot say, in English. No history ("previously", "now", "since the
change", a date, who asked for it): that belongs to git and the task. No tracker key (`VK-12`, `AB-123`) in any
comment: say what the code does. A standard's name is fine (`UTF-8`, `ISO-8601`).

```ts
/** Settings follow the PM to any browser: the server keeps the shared part. */
```

```ts
/** Settings now go to the server (VK-7, the PM asked on 3 Dec). */  <- refused: history and a key
```

## Where a block is required

Every export: a function, a class, an interface, a type, an enum, an exported `const` (an arrow function included).
A method, an unexported helper or a local gets a block only when it has a rule to state. A file opens with a block
saying what it is.

```ts
/** What the page needs from outside: the plan, the settings and money received, from the local server. */
export interface PlanSource { ... }
```

```ts
export const hm = (min: number): string => ...  <- refused: an export with no block
```

## Shape: one sentence, then `@remarks`

The summary (everything before the first tag) is one sentence: a `.`, `!` or `?` followed by a capital ends it, and
so does a blank line (`e.g.`, `i.e.`, `vs.`, `etc.` and code spans do not). Everything longer goes under `@remarks`,
after one blank line. No empty block, no block of tags only.

```ts
/**
 * Refresh (and retry): pull the tasks and hand GanttApp the new plan.
 *
 * @remarks
 * Rejects when the pull fails, so GanttApp keeps the plan it has.
 */
```

```ts
/** Refresh: pull the tasks. Rejects when the pull fails. */  <- refused: two sentences
```

## Tags

Allowed, and nothing else (`tsdoc.json`, `jsdoc/check-tag-names`): `@remarks`, `@throws The {@link X} when ...`,
`@see`, `{@link X}`, and ours:

| Tag           | Header                                  | Marks                                                       |
| ------------- | --------------------------------------- | ----------------------------------------------------------- |
| `@knownIssue` | `@knownIssue <category> - <summary>`    | working code with a deferred defect (no key: see above)     |
| `@invariant`  | `@invariant <rule>`                     | a rule that always holds and the types cannot express       |
| `@security`   | `@security <who can reach it> - <what>` | a guard: a secret, an access check                          |
| `@perf`       | `@perf <why>`                           | a deliberate choice for speed that must not be "simplified" |

**A page part built before the designer drew it** is a `@knownIssue` of category `design`, on the TSDoc block of
the component or function that carries the provisional choice, never a separate tag (`@todo`, `@needsDesign`):
`@knownIssue design - <what was decided without the designer>, project/dialogs/<the thread's file>`. It is built
only from the design system's existing parts (`design.md`), the thread to the designer is written in the same
change, and the marker goes in the change that takes the designer's answer.

Never `@param` or `@returns`: the signature carries them; say the intent in the summary. Not `@example`, `@module`,
`@todo` either. A new tag goes into `apps/gantt/web/tsdoc.json` and `lint/docs.ts` in the same commit.

```ts
/**
 * Open the page: the plan starts loading at once, the page is drawn once the settings are in.
 *
 * @invariant GanttApp mounts only once the server's copy of the settings is in.
 */
```

```ts
/** Adds a payment. @param payment - the payment @returns the saved one */  <- refused
```

TSDoc syntax: `{`, `}`, `<`, `>` and a mid-word `@` in prose go into a code span (`` `{}` ``,
`` `POST /api/payments/<id>` ``) or get a backslash; a code span opens and closes on one line.

## Tests (`apps/gantt/web/test/`)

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
