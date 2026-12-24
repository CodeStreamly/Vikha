---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'ee/**'
  - 'scripts/**'
---

# A pattern in a nearby file is a hypothesis

Before repeating how existing code uses a library, check it in Context7 at the version the lockfile pins. If the docs
say it is current, repeat it; if they say it is outdated, do it the documented way and mark the old places
`@knownIssue` with their issue (`agents/defects.md`); if they say nothing, call the pattern a hypothesis in the
report. This does not cover the project's own conventions that have no outside source (naming, folders, how
dependencies are wired): those are in `.claude/rules/`.
