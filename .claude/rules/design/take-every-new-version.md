---
paths:
  - 'apps/*/web/**'
  - 'apps/*/design-system/**'
---

# Every new design version is taken whole, as soon as it is published

The design runs ahead of the product: a version holds screens no task has built yet. Take the latest version as
soon as it is published, whole; do only what keeps today's page working (renames, changed props). A new window
whose handler the page does not pass stays read-only until its own task switches it on.

How: the skill `take-design-version` (`.claude/skills/take-design-version/SKILL.md`).
