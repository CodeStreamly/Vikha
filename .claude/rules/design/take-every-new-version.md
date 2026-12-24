---
paths:
  - 'apps/*/web/**'
  - 'apps/*/design-system/**'
---

# Every new design version is taken whole, the day it is published, as its own commit

A version holds screens no task has built yet (`design/the-design-runs-ahead.md`). Take the latest version the day
it is published, whole, as its own commit; do only what keeps today's page working (renames, changed props). A new
window whose handler the page does not pass stays read-only until its own task switches it on.

Taking a version writes into the main copy, so it goes in before other unfinished work is brought there: a version
left behind a batch of uncommitted work waits as long as the batch does, and the next one arrives on top of it.

How: the skill `take-design-version` (`.claude/skills/take-design-version/SKILL.md`).
