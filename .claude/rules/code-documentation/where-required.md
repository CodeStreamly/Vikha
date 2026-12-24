---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# Every export carries a TSDoc block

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
