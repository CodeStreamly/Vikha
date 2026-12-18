---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# A name never says new, old, helper or util

- A name says what a thing is or does. `new`, `old`, `legacy`, `v2`, `temp`, `final`, `helper`, `util`, `manager`,
  `data`, `info` are not names; as a role they are fine (`next_run`, `temp_dir`).
- A changed value is named by its role in the change: `before` / `after`, `requested`, `target`.
- An abbreviation is a word: `jira_id`, `httpUrl`, `loadPlan`. Units go into the name when the type does not carry
  them: `hours`, `days`, `amount_usd`.
- Booleans read as a statement: `is_paid`, `hasReceipts`, `canEdit`.
