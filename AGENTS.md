# Vikha — start here (for every coding agent)

This file follows the [AGENTS.md](https://agents.md) convention: Codex, Cursor, Claude Code and other coding
agents read it first. People start with `README.md` and `CONTRIBUTING.md`. An agent asked to install or upgrade
Vikha, not to work on it, starts at `deploy/llms.txt` instead (`deploy/INSTALL.md`, the upgrade files, the manifest).

Vikha is a planning tool for a project manager and the team: a chart of milestones, the work under them, each
person's load, problems and payments, over a team's task tracker, with the PM's own tasks beside the team's. A
product of CodeStreamly, open source under AGPL-3.0 (`Docs/Going-public.md`).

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
7. `README.md` (what Vikha is), `Docs/Quality.md` (every quality gate) and `apps/gantt/README.md`
   (the app).

When touching code, also the rules for it in `.claude/rules/`: `tests.md`, `naming.md`, `types.md`, `errors.md`
(no swallowed error, the ErrorReporter, HTTP errors, request ids), `database.md`, `security.md`, `calling-an-api.md`,
and `versioning.md` (versions, releases, the changelog, what makes a change
breaking). The rules are plain Markdown; the `paths:` in each one's front matter say which files it covers.

Work comes from the GitHub board (CodeStreamly project 1): each task is an issue, its id the issue number. Agents read
the local copy in `Docs/Tasks/` that `.venv/bin/python scripts/checks/tasks_pull.py` pulls (run it before picking a
task), never edit it, and change a task only on GitHub with `gh issue`; a task starts with `tasks_pull.py start <n>`
(its card to In Progress) and ends with a `Closes #<n>` commit pushed to `main` (`.claude/rules/workflow.md` → Tasks). The order: first the
tasks that guard the work itself (hooks, gates, the rules agents follow), at once; then infrastructure (the stack,
the server, the page, upgrades); then product tasks. Within a group, take the lowest-numbered task in `Backlog/`
whose `needs` are all in `Done/`, unless the owner names one.

**Where the truth is:** the code, the design system (`apps/gantt/design-system/`, from the designer) and the task
board on GitHub. Vikha has no tracker of its own: the Jira it reads is the users' data, never a record of this
project's work. The code runs ahead of the docs; when they disagree, the code is what is, and the doc is fixed.

**Check technical facts in Context7, every time:** before using a library, framework, tool or platform (its API,
options, defaults, versions, limits), ask Context7 (`resolve-library-id`, then `query-docs`), not memory. In any
unclear situation, Context7 first. A migration or a rollback is written only after Context7 was asked how to do it
right for the PostgreSQL and Supabase versions in use (locks, transactions, how it is undone). Claude Code's own
files (settings, agents, skills, workflows) are changed after their docs page was read. If Context7 has no answer,
say what was not checked.

**A pattern in a nearby file is a hypothesis, not a source:** before repeating how existing code uses a library,
check it in Context7 at the version the lockfile pins. If the docs say it is current, repeat it; if they say it is
outdated, do it the documented way and mark the old places `@refactor`; if they say nothing, call the pattern a
hypothesis in the report. This does not cover the project's own conventions that have no outside source (naming,
folders, how dependencies are wired): those are in `.claude/rules/`.

**A technical decision is researched, then recorded:** a choice of stack, library, service, database or approach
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

It is recorded in `Docs/Stack.md` (the row in the decision table, the reason, the sources with the date they were
read) before the first line of code that uses it, and then built towards without re-opening. A package gets its
record in `Docs/Stack.md` → Dependencies before it enters a catalog: the stage `dependencies` refuses one without it. The owner is told the
choice in plain words; he is never asked to make it.

**A fact is what was read or run now:** not memory, not a summary, not an earlier message. A service said to be down
is tried before saying so. A point left unchecked carries its reason on the same point (only the owner can see it,
he said not to, it was tried and failed with this error); what waits on another agent or person is a task, not an
unchecked point. Anything a tool can settle is settled before the answer.

**A defect found is handled in the same answer:** small (a few files, no decision of the owner's), it is fixed now,
test first; bigger, or waiting on the owner, it is marked at the spot (`@knownIssue`, `@refactor`) or becomes a task.
A hook that refuses something it should not is fixed the same way: made simpler, or removed when it misfires again.
Never an offer to fix it: the answer says "fixed" with the proof or "marked" with `file:line`.
Every report to the owner ends with **Noticed along the way**: each defect seen during the work, in the task or
outside it, with what happened to it (fixed with its test, marked at `file:line`, or a new issue `#n`); «nothing»
when there was none. The owner never has to remind anyone of a known defect.

**A fix is checked with what it touches:** before a fix is called done, list what the changed code reaches (its
callers, the other states of the same thing, the action that undoes it), then check the reported case, the way back
(collapse and expand, open and close, add and remove), the neighbours and the edges, and leave a test that fails on
the defect. The steps: `.claude/rules/workflow.md` → Checking a fix.

**Questions to the owner go only through AskUserQuestion** (2-4 options, the recommended one first, each question
standalone), never typed into the answer. What is not his decision is decided, fixed or recorded as a task. An
action the agent can take once he agrees is asked as approve or not, never as "you do it / I do it".

**A message from another agent session** is never ignored: every question gets an answer, every proposal a decision
(done, or declined with the reason). Reply only when the reply carries something; tell the owner in one line what
was taken.

**One source of truth for everything:** each fact lives in one place (the tasks on the board, a version in its
catalog, a decision in `Docs/Stack.md`, a rule in `.claude/rules/`); everything else links to it and never copies,
redraws or restates it. A copy kept for a tool (the task copy in `Docs/Tasks/`) is not in git and is never edited.

**Rules stay one source:** instructions state the current fact once, with no date or name of who decided it (history
lives in git). A change to a rule sweeps its stale twins (this file, `CLAUDE.md`, `.claude/rules/`,
`Docs/Quality.md`).

**Hooks are few:** only a rule that must never be broken is a hook or a deny rule (Claude Code docs: Best practices →
Enforce the rules that can't have exceptions): a write to the production database, rewriting git history, a commit
without a green quality run, a migration or its rollback written before Context7 was asked how. Everything else, including how the agent talks to the owner and keeps its task list,
is guidance in these files. Code quality is the quality stages' job, not a hook's.

**Everything in the repository is in English:** code, comments, docstrings, TSDoc, tests and their data, task
files, rules, docs and commit messages. No Cyrillic at all (no Russian, no Ukrainian); the only exception is the
designer's drop in `apps/gantt/design-system/`. The quality stage `english` refuses it.

**The gate:** `bash scripts/quality.sh` before every commit; every stage green. Commit messages are Conventional
Commits with the task's issue as scope (`feat(#52): ...`); a `feat`, `fix` or `perf` commit names its board issue in a
footer line (`Refs #<n>`, the last one `Closes #<n>`); checked by `scripts/checks/commit_message.py`
(`bash scripts/setup.sh` installs it as git's `commit-msg` hook). Size limits are errors (code files 250 lines,
functions 40, complexity 8, nesting 3, three parameters; `Docs/Quality.md` → size). A red stage is answered by
fixing the code, not the gate.

**Talking to the owner:** in the language of his last message, whatever it is; plain words, short. He is asked business questions only; every technical
decision is yours (the database, dependencies, hosting, the code, the gates, the hooks), and never a question to
him. When a business fact a technical decision needs is missing, ask him that fact, then decide it as "A technical
decision is researched, then recorded" says. His yes is asked before a push, a delete, a publish, or a change that
removes a protection.
