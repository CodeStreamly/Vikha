---
name: make-a-technical-decision
description: Research and record a technical choice for Vikha (stack, library, service, database, approach) - candidates from the docs, whether each is alive, production reports, the choice and its plan. Use before adding a dependency or choosing an approach.
---

# Making a technical decision

A choice of stack, library, service, database or approach
starts from the business facts that decision depends on (whichever they are for it: load, growth, deadlines, where the
users are, money, the law) and is made only after research done now:

1. The candidates, at least two: the official docs (Context7 first, then the vendor's site) for what each does and
   does not do against those facts.
2. Whether each is alive: the latest release and its date, how often it releases, open and closed issues, the
   licence, known security advisories (the package registry and the repository, read now).
3. What people who run it write: migration stories, complaints and limits met in production (web search), each
   with its link and date.
4. The choice, why it beats the others, what it costs, and a plan by milestones: what holds now and what changes as
   the business grows.

It is recorded once, in the task that brings it (the reason and the sources with the date they were read), before
the first line of code that uses it, and then built towards without re-opening. What the code uses, and at which
version, is the code itself: the catalog in `pnpm-workspace.yaml` (an entry held below its latest says why in a
comment beside it), the lock file, `pyproject.toml`. A decision for later is a task on the board. The owner is told
the choice in plain words; he is never asked to make it.
