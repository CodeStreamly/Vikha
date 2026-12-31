# Vikha — start here (for every coding agent)

This file follows the [AGENTS.md](https://agents.md) convention. People start with `README.md` and `CONTRIBUTING.md`;
an agent asked to install or upgrade Vikha, not to work on it, starts at `deploy/llms.txt`.

Vikha is a planning tool for a project manager and the team: a chart of milestones, the work under them, each
person's load, problems and payments, over a team's task tracker, with the PM's own tasks beside the team's. A
product of CodeStreamly, open source under AGPL-3.0 (`Docs/Going-public.md`).

What Vikha does and does not do yet, area by area, is told from `Docs/Product.md` down: open the one page you need.

How projects are run is not invented here: what Vikha does by itself, warns about or shows first follows the established
practice of project management, read before it is proposed (`.claude/rules/product/established-practice.md`).

Every rule is one short Markdown file in a folder of `.claude/rules/` (their graph: `Docs/Rules-graph.md`). Claude Code loads them by itself, those with
`paths:` in their front matter only when matching files are touched; another agent reads them by hand before any
work, in this order: `agents/` (how an agent works here), `product/` (decisions the owner already made: build towards
them, never re-ask them; read the whole folder before a product question), `workflow/`, `design/`, then
`architecture/` and `code-documentation/` before writing code, and the folder named for what it touches. Then
`README.md`, `Docs/Quality.md` (how quality is held) and `apps/gantt/README.md` (how the app is run).

Procedures of several steps are skills, one folder each in `.claude/skills/`: a skill's `SKILL.md` opens with what
it does and when to use it.

Work comes from Vikha itself, the hosted copy's project VH: each task is a card, its id the key `VH-<n>`
(`.claude/rules/workflow/tasks.md`). What is begun is finished first (`.claude/rules/workflow/finish-before-starting.md`);
on the owner's Mac, what is begun and where it lies: `.claude/state/handover/START-HERE.md`, read before any work.

**Where the truth is:** the code, the design system (`apps/gantt/design-system/`, from the designer) and the cards
in Vikha; GitHub keeps outside people's reports. The Jira Vikha reads is the users' data, never a record of this
project's work. The code runs ahead of the docs; when they disagree, the code is what is, and the doc is fixed.
