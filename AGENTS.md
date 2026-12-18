# Vikha — start here (for every coding agent)

This file follows the [AGENTS.md](https://agents.md) convention: Codex, Cursor, Claude Code and other coding
agents read it first. People start with `README.md` and `CONTRIBUTING.md`. An agent asked to install or upgrade
Vikha, not to work on it, starts at `deploy/llms.txt` instead (`deploy/INSTALL.md`, the upgrade files, the manifest).

Vikha is a planning tool for a project manager and the team: a chart of milestones, the work under them, each
person's load, problems and payments, over a team's task tracker, with the PM's own tasks beside the team's. A
product of CodeStreamly, open source under AGPL-3.0 (`Docs/Going-public.md`).

Every rule is one short Markdown file in a folder of `.claude/rules/`; Claude Code loads them by itself (those with
`paths:` in their front matter only when matching files are touched). Another agent reads them by hand, in this
order, before any work:

1. `.claude/rules/agents/`: how an agent works here: facts, Context7, decisions, defects, the gate, the owner,
   parallel work, cloud sessions, how a rule is written.
2. `.claude/rules/product/`: what Vikha is becoming. Each file holds decisions the owner already made: build towards
   them, never re-ask them.
3. `.claude/rules/workflow/`: tasks on the board, the session's task list, done means, commit messages, never.
4. `.claude/rules/design/`: the look comes only from the design system, and what to do when it lacks something.
5. `.claude/rules/architecture/` and `.claude/rules/code-documentation/` before writing code.
6. `README.md` (what Vikha is), `Docs/Quality.md` (every quality gate) and `apps/gantt/README.md` (the app).

When touching code, also the rules for it: `tests/`, `naming/`, `types/`, `errors.md` (no swallowed error, the
ErrorReporter, HTTP errors, request ids), `database/`, `security/`, `calling-an-api/` and `versioning/` (versions,
releases, the changelog, what makes a change breaking).

Procedures of several steps are skills in `.claude/skills/`: `check-a-fix` (every fix), `run-vikha` (start the app),
`take-design-version` (bring in a new design system),
`move-a-task` (the board), `bring-in-a-worktree` (parallel work on the Mac), `make-a-technical-decision`.

Work comes from the GitHub board (CodeStreamly project 1): each task is an issue, its id the issue number
(`.claude/rules/workflow/tasks.md`).

**Where the truth is:** the code, the design system (`apps/gantt/design-system/`, from the designer) and the task
board on GitHub. Vikha has no tracker of its own: the Jira it reads is the users' data, never a record of this
project's work. The code runs ahead of the docs; when they disagree, the code is what is, and the doc is fixed.
