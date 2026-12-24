---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# A TSDoc block says what the code is today and what its types cannot say

The code as it is today, what its types cannot say, in English. No history ("previously", "now", "since the
change", a date, who asked for it): that belongs to git and the task. No tracker key (`VK-12`, `AB-123`) in any
comment: say what the code does; the one number a block carries is a `@knownIssue`'s open issue, `(#n)`
(`tags.md`). A standard's name is fine (`UTF-8`, `ISO-8601`).

```ts
/** Settings follow the PM to any browser: the server keeps the shared part. */
```

```ts
/** Settings now go to the server (VK-7, the PM asked on 3 Dec). */  <- refused: history and a key
```
