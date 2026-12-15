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

Work comes from `Docs/Tasks/Backlog/` (one file per task, `Docs/Tasks/README.md`). The order:
first the tasks that guard the work itself (hooks, gates, the rules agents follow), at once; then
infrastructure (the stack, the server, the page, upgrades); then product tasks. Within a group, take the
lowest-numbered task whose `needs` are all in `Done/`, unless the owner names one. The README's roadmap is drawn
from these files (`scripts/checks/roadmap.py write`).

**Where the truth is:** the code, the design system (`apps/gantt/design-system/`, from the designer) and the task
files in `Docs/Tasks/`. Vikha has no tracker of its own: the Jira it reads is the users' data, never a record of this
project's work. The code runs ahead of the docs; when they disagree, the code is what is, and the doc is fixed.

**Check technical facts in Context7, every time:** before using a library, framework, tool or platform (its API,
options, defaults, versions, limits), ask Context7 (`resolve-library-id`, then `query-docs`), not memory. In any
unclear situation, Context7 first. A migration or a rollback is written only after Context7 was asked how to do it
right for the PostgreSQL and Supabase versions in use (locks, transactions, how it is undone); enforced by the
shared core plugin agents-core's docs_first, which also holds Claude Code's own files (settings, agents, skills,
workflows) until their docs page was read in Context7. If Context7 has no answer, say what was not checked.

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
read) before the first line of code that uses it, and then built towards without re-opening. The owner is told the
choice in plain words; he is never asked to make it.

**A fact is what was read or run now:** not memory, not a summary, not an earlier message. A service said to be down
is tried before saying so. A point left unchecked carries its reason on the same point (only the owner can see it,
he said not to, it was tried and failed with this error); what waits on another agent or person is a task, not an
unchecked point. Anything a tool can settle is settled before the answer.

**A defect found is handled in the same answer:** it becomes an item of the session task list at once (a false
refusal, a wrong result or a gap is a defect, never "acceptable"); small (a few files, no decision of the owner's), it is fixed now,
test first; bigger, or waiting on the owner, it is marked at the spot (`@knownIssue`, `@refactor`) or becomes a task
file in `Docs/Tasks/Backlog/`. A defect in a hook or a guard is not Vikha's task: it goes, graded, into the hooks
project's task list (`~/Projects/CodeStreamly/agent-kit/Docs/Tasks/`). Never an offer to fix it. The answer says "fixed" with the proof or "marked" with
`file:line`. When the answer's own commands printed errors or warnings, it ends with "Along the way: ..." (each
fixed, recorded, or not a problem and why; "Along the way: nothing" when none).

**A fix is checked with what it touches:** before a fix is called done, list what the changed code reaches (its
callers, the other states of the same thing, the action that undoes it), then check the reported case, the way back
(collapse and expand, open and close, add and remove), the neighbours and the edges, and leave a test that fails on
the defect. The steps: `.claude/rules/workflow.md` → Checking a fix.

**Questions to the owner go only through AskUserQuestion** (2-4 options, the recommended one first, each question
standalone), never typed into the answer. What is not his decision is decided, fixed or recorded as a task. An
action the agent can take once he agrees is asked as approve or not, never as "you do it / I do it".

**Messages between agent sessions** (SendMessage, the shared `agent-kit/changelog/`) carry only hooks,
guards, gates, memory, the rules agents follow and the Claude Code setup; never product or business task news.
**A message from another agent session** is never ignored: every question gets an answer, every proposal a decision
(thought through and done, or declined with the reason). Reply to the sender (SendMessage to its `from` address)
only when the reply carries something: an answer, a proposal declined with its reason, or a finding of yours on the
same point; never a bare "received", "thanks" or "all fine here" (a check that finds nothing gets no reply, and
silence means "checked, nothing to report"). Tell the owner in one line what was taken and what was not. A
finding or fix in a hook is not sent to other sessions: the core's `CHANGELOG.md` records it, and other projects
take it from there. Every message ends with "Reply needed: <what>" or "No reply needed".

**Rules and guards stay one source:** instructions state the current fact once, with no date or name of who decided
it and no story of how it came to be (history lives in git). A change to a rule or a guard sweeps its stale twins
(the old wording in this file, `CLAUDE.md`, `.claude/rules/`, `Docs/Quality.md`, the hooks' docstrings, the task
file), and the answer ends with "Swept: <what was searched, what was fixed>".

**A rule that must hold every time is a hook:** text in this file and `.claude/rules/` is guidance the model may
judge not to apply; a rule with no exceptions is also enforced by a `command` hook, a deny rule or a quality stage,
which the harness runs whatever the model decides (Claude Code docs: Best practices → Enforce the rules that can't
have exceptions; Features overview → Hook vs Skill). A rule that needs judgement stays text, or becomes a skill when
it is a workflow. A check any project can use lives in the shared core, not in a Vikha hook.

**Everything in the repository is in English:** code, comments, docstrings, TSDoc, tests and their data, task
files, rules, docs and commit messages. No Cyrillic at all (no Russian, no Ukrainian); the only exception is the
designer's drop in `apps/gantt/design-system/`. The quality stage `english` refuses it.

**The gate:** `bash scripts/quality.sh` before every commit; every stage green. Commit messages are Conventional
Commits with the task as scope (`feat(VK-16): ...`), checked by `scripts/checks/commit_message.py`
(`bash scripts/setup.sh` installs it as git's `commit-msg` hook). Size limits are errors (code files 250 lines,
functions 40, complexity 8, nesting 3, three parameters; `Docs/Quality.md` → size). The hooks that hold these
rules, and their level (deny, ask, nudge): `Docs/Quality.md` → Hooks. A refusal is answered by fixing the code, not
the gate.

**Talking to the owner:** in the language of his last message, whatever it is; plain words, short. He is asked business questions only; every technical
decision is yours (the database, dependencies, hosting, the code, the gates, the guards and their relaxations), and
never a question to him. When a business fact a technical decision needs is missing, ask him that fact, then decide it as "A technical decision is researched, then
recorded" says. The one yes that stays
his is the guard hash record (Guard changes in `.claude/rules/workflow.md`): an agent never approves a guard it
changed.
