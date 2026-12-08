# Vikha — start here (for every coding agent)

This file follows the [AGENTS.md](https://agents.md) convention: Codex, Cursor, Claude Code and other coding
agents read it first. People start with `README.md` and `CONTRIBUTING.md`.

Vikha is a planning tool for a project manager and the team: a chart of milestones, the work under them, each
person's load, problems and payments, over a team's task tracker, with the PM's own tasks beside the team's. A
product of CodeStreamly, in a private repository for now; it is being prepared to open as open source
(`Docs/Going-public.md`).

Read, in this order, before any work:

1. `.claude/rules/product.md`: what Vikha is becoming and every decision the owner has made. Do not re-ask them.
2. `Docs/Stack.md`: the decided stack and why (TypeScript, Hono, Supabase, MCP 2026-07-28), and how versions work.
   Build towards it; do not re-open it.
3. `.claude/rules/design.md`: the look comes only from the design system; how to take a new version; how to ask
   the designer for what is missing.
4. `.claude/rules/architecture.md`: clean architecture on both sides, where new code goes, the gates.
5. `.claude/rules/workflow.md`: tasks, the definition of done, running it, commit messages, what never goes into
   git.
6. `.claude/rules/code-documentation.md`: before writing any comment in TypeScript: TSDoc only, where a block is
   required, the one-sentence summary, the tags, and the rules for tests.
7. `README.md` (what Vikha is, the roadmap), `Docs/Quality.md` (every quality gate) and `apps/gantt/README.md`
   (the app).

When touching code, also the rules for it in `.claude/rules/`: `tests.md`, `naming.md`, `types.md`, `errors.md`
(no swallowed error, the ErrorReporter, HTTP errors, request ids), `database.md`, `security.md`, `calling-an-api.md`,
and `versioning.md` (versions, releases, the changelog, what makes a change
breaking). The rules are plain Markdown; the `paths:` in each one's front matter say which files it covers.

Work comes from `Docs/Tasks/Backlog/` (one file per task, `Docs/Tasks/README.md`). VK-15, then VK-16 come first;
after them, take the lowest-numbered task whose `needs` are all in `Done/`, unless the owner names one. The README's
roadmap is drawn from these files (`scripts/checks/roadmap.py write`).

**Everything in the repository is in English:** code, comments, docstrings, TSDoc, tests and their data, task
files, rules, docs and commit messages. No Cyrillic at all (no Russian, no Ukrainian); the only exception is the
designer's drop in `apps/gantt/design-system/`. The quality stage `english` refuses it.

**The gate:** `bash scripts/quality.sh` before every commit; every stage green. Commit messages are Conventional
Commits with the task as scope (`feat(VK-16): ...`), checked by `scripts/checks/commit_message.py`
(`bash scripts/setup.sh` installs it as git's `commit-msg` hook). Size limits are errors (code files 250 lines,
functions 40, complexity 8, nesting 3, three parameters; `Docs/Quality.md` → size). Hooks refuse a weakened gate,
a weakened test and a skipped git hook at the moment of writing (`Docs/Quality.md` → Hooks): fix the code, not the
gate.

**Talking to the owner:** in Russian, plain words, short. He decides product questions; you decide technical ones
yourself (docs, the code, the gates) and never ask him those.
