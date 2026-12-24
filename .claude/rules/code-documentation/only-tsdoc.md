---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# The only comment is a TSDoc block

A `/** ... */` block, on the code it explains. No `//`, no plain `/* */`, anywhere: what one would say goes into the
block above the code, into a better name, or nowhere. Tooling lines pass: a shebang, the SPDX licence lines every
source file opens with (stage `licence-headers`), a `/// <reference>`. Never an
`eslint-disable` or any other ESLint directive: a finding is fixed, not silenced. Never `TODO`, `FIXME`, `XXX`,
`HACK`, `TBD`, `WIP`: known debt is a `@knownIssue` (`code-documentation/tags.md`).

```ts
/** The official rate the form prefills, or null when there is none or the source did not answer. */
export async function officialRate(...)
```

```ts
// try the rate source first, fall back to null  <- refused: a line comment
```
