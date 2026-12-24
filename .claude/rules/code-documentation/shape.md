---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# A TSDoc block is one sentence, then @remarks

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
