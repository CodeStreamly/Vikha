# Vikha — start here (for every coding agent)

This file follows the [AGENTS.md](https://agents.md) convention. People start with `README.md` and `CONTRIBUTING.md`;
an agent asked to install or upgrade Vikha, not to work on it, starts at `deploy/llms.txt`.

Vikha is a planning tool for a project manager and the team: a chart of milestones, the work under them, each
person's load, problems and payments, over a team's task tracker, with the PM's own tasks beside the team's. A
product of CodeStreamly, open source under AGPL-3.0 (`Docs/Going-public.md`).

Every rule is one short Markdown file in a folder of `.claude/rules/` (their graph: `Docs/Rules-graph.md`). Claude Code loads them by itself, those with
`paths:` in their front matter only when matching files are touched; another agent reads them by hand before any
work, in this order: `agents/` (how an agent works here), `product/` (decisions the owner already made: build towards
them, never re-ask them; read the whole folder before a product question), `workflow/`, `design/`, then
`architecture/` and `code-documentation/` before writing code, and the rules for what it touches (`tests/`,
`naming/`, `types/`, `errors.md`, `database/`, `security/`, `calling-an-api/`, `versioning/`). Then `README.md`,
`Docs/Quality.md` (every quality gate) and `apps/gantt/README.md` (the app).

Procedures of several steps are skills in `.claude/skills/`: `check-a-fix`, `run-vikha`, `take-design-version`,
`move-a-task`, `bring-in-a-worktree`, `make-a-technical-decision`, `create-bug-report`,
`create-business-requirements`.

Work comes from the GitHub board (CodeStreamly project 1): each task is an issue, its id the issue number
(`.claude/rules/workflow/tasks.md`).

**Where the truth is:** the code, the design system (`apps/gantt/design-system/`, from the designer) and the task
board on GitHub. Vikha has no tracker of its own: the Jira it reads is the users' data, never a record of this
project's work. The code runs ahead of the docs; when they disagree, the code is what is, and the doc is fixed.
