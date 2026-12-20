---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# TSDoc prose puts braces, angle brackets and a mid-word `@` in a code span

TSDoc syntax: `{`, `}`, `<`, `>` and a mid-word `@` in prose go into a code span (`` `{}` ``,
`` `POST /api/payments/<id>` ``) or get a backslash; a code span opens and closes on one line.
