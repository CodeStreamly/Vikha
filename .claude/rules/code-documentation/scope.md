---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# Comments in TypeScript are TSDoc only

Read this before writing any comment in the page (`apps/gantt/web`), the server, the shared domain, their tests, the
page's lint rules or the plugin (`plugins/vikha-time`). ESLint holds all of it (`apps/gantt/web/lint/`: `docs.ts` says
which rule applies where, `rules/` are our own); when this file and the rules disagree, change both in one commit.
Python is not covered here.
