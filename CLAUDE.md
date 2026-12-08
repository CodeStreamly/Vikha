# Vikha — start here

Vikha is a planning tool for a project manager and the team: a chart of milestones, the work under them, each
person's load, problems and payments, over a team's task tracker, with the PM's own tasks beside the team's. A
product of CodeStreamly, in a private repository; one day it may be opened as open source.

Read, in this order, before any work:

1. `.claude/rules/product.md`: what Vikha is becoming and every decision the owner has made. Do not re-ask them.
2. `.claude/rules/design.md`: the look comes only from the design system; how to take a new version; how to ask
   the designer for what is missing.
3. `.claude/rules/architecture.md`: clean architecture on both sides, where new code goes, the gates.
4. `.claude/rules/workflow.md`: tasks, the definition of done, running it, commits, what never goes into git.
5. `.claude/rules/code-documentation.md`: before writing any comment in TypeScript: TSDoc only, where a block is
   required, the one-sentence summary, the tags, and the rules for tests.
6. `README.md` (the repository and every quality gate) and `apps/gantt/README.md` (the app).

Work comes from `Docs/Tasks/Backlog/` (one file per task, `Docs/Tasks/README.md`). Take the lowest-numbered task
whose `needs` are all in `Done/`, unless the owner names one.

**Everything in the repository is in English:** code, comments, docstrings, TSDoc, tests and their data, task
files, rules, docs and commit messages. No Cyrillic at all (no Russian, no Ukrainian); the only exception is the
designer's drop in `apps/gantt/design-system/`. The quality stage `english` and a PreToolUse hook on Write and Edit
(`scripts/checks/english.py`) refuse it.

**Talking to the owner:** in Russian, plain words, short. He decides product questions; you decide technical ones
yourself (docs, the code, the gates) and never ask him those.
