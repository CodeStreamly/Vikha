# Vekha — start here

Vekha is a planning tool for a project manager and the team: a chart of milestones, the work under them, each
person's load, problems and payments, over a team's task tracker, with the PM's own tasks beside the team's. A
product of CodeStreamly, in a private repository; one day it may be opened as open source.

Read, in this order, before any work:

1. `.claude/rules/product.md`: what Vekha is becoming and every decision the owner has made. Do not re-ask them.
2. `.claude/rules/design.md`: the look comes only from the design system; how to take a new version; how to ask
   the designer for what is missing.
3. `.claude/rules/architecture.md`: clean architecture on both sides, where new code goes, the gates.
4. `.claude/rules/workflow.md`: tasks, the definition of done, running it, commits, what never goes into git.
5. `README.md` (the repository and every quality gate) and `apps/gantt/README.md` (the app).

Work comes from `Docs/Tasks/Backlog/` (one file per task, `Docs/Tasks/README.md`). Take the lowest-numbered task
whose `needs` are all in `Done/`, unless the owner names one.

**Talking to the owner:** in Russian, plain words, short. He decides product questions; you decide technical ones
yourself (docs, the code, the gates) and never ask him those.
