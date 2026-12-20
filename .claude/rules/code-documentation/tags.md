---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# A TSDoc block uses only the allowed tags

Allowed, and nothing else (`tsdoc.json`, `jsdoc/check-tag-names`): `@remarks`, `@throws The {@link X} when ...`,
`@see`, `{@link X}`, and ours:

| Tag           | Header                                    | Marks                                                                                |
| ------------- | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `@knownIssue` | `@knownIssue <category> - <summary> (#n)` | working code with a deferred defect, `#n` its open board issue (`agents/defects.md`) |
| `@invariant`  | `@invariant <rule>`                       | a rule that always holds and the types cannot express                                |
| `@security`   | `@security <who can reach it> - <what>`   | a guard: a secret, an access check                                                   |
| `@perf`       | `@perf <why>`                             | a deliberate choice for speed that must not be "simplified"                          |

A page part built before the designer drew it: `code-documentation/design-marks.md`. The prose around the tags:
`code-documentation/tsdoc-syntax.md`.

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
