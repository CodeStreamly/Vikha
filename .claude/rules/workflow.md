# How work is done

## Tasks

- `Docs/Tasks/Backlog/VK-<n> <title>.md` → when done, `git mv` to `Docs/Tasks/Done/` unchanged. No epics, no stages.
- A new task is cut only from an agreed decision or a design record; anything else is a question to the owner.
- VK-15, then VK-16 come first (`Docs/Stack.md` → Order of work); the product tasks follow on the new stack.
- Parallel work: each task goes to its own git worktree, through the `worker` subagent (`.claude/agents/worker.md`,
  `isolation: worktree`) or `claude --worktree <task>` for an agent the owner watches himself. Claude Code calls
  `scripts/worktree_create.sh`, which makes `.claude/worktrees/<name>` on branch `worktree-<name>` and runs
  `bash scripts/setup.sh` there. In its worktree an agent commits on its own branch through the gate and never
  pushes, merges or touches another branch; the app runs from the main copy only. The main session merges a
  branch after its green run, has the guards recorded if they changed (Guard changes, below), then removes the worktree with
  `git worktree remove .claude/worktrees/<name>` (no `--force`; the branch stays). Claude Code's own removal runs
  `scripts/worktree_remove.sh`, which removes a worktree only when its branch is merged and nothing in it is
  uncommitted.

## Guard changes

A guard file changed (the stage `guards`, or the core's list at session start) is recorded only on the owner's yes,
and he cannot judge a weakening from a click, so the check comes first:

1. The main agent runs a separate reviewer subagent on the guard diff since the last record, and only the diff (never
   the author's explanation): does any change let through something that was refused before? The reviewer also runs
   the guard tests (`scripts/checks/tests`, the core's `tests/run.sh`) and gives a verdict per file: does not weaken,
   or weakens: what starts to pass.
2. Each weakening is the main agent's technical decision, never a question to the owner: a hole (a way to write a
   test, delete or slip past a check) takes that file back to its recorded version; a relaxation that removes a
   false refusal and opens no hole is kept, with its reason and test row in the changelog. One review round per
   batch: nothing is fixed and reviewed again in the same batch. A hole the review found, the false refusal its
   revert brings back, and a hole the recorded version already had each become a graded point in the hooks project's
   task list (`~/Projects/CodeStreamly/agent-kit/Docs/Tasks/`), fixed in a later batch.
3. Once every verdict is in and no hole is left, the main agent asks the core's question (worded as the core's
   `guard_manifest.py check` prints it, listing every item of `guard_manifest.py items`) through AskUserQuestion
   with yes and no, saying in plain words in the owner's language, per file, what changed and the reviewer's verdict, each kept relaxation
   with its reason. The question check (`.claude/settings.json`, PreToolUse on AskUserQuestion) refuses one without
   the verdicts.
4. On his yes the main agent runs `python3 ~/Projects/CodeStreamly/agent-kit/core/hooks/guard_manifest.py
record-asked <repository>`, alone on the line; the core's `own_config.py` lets it through once for that answer.

## The session's task list

The owner follows the agent's work in Claude Code's task list (Ctrl+T); the task files above are the project's
work, this list is the session's. It is shared across sessions (`CLAUDE_CODE_TASK_LIST_ID=vikha` in
`.claude/settings.json`), so a new session finds the open items, and the shared plugin agents-core's `handoff`
(SessionStart; `.claude/agents-core.toml` → `[handoff]`) tells it the owner's last words in the session before.

- **No item, no work.** Every ask of the owner becomes items before the first tool call; the item worked on is
  `in_progress` and says what the agent does now: the list changed after the owner's last message and in the last
  15 minutes, and an ask of several parts has an item per part. Claude Code empties the list once every item is
  completed, so new work after that needs a new item first. Held by the shared plugin agents-core's `task_gate`
  (PreToolUse, every tool; `.claude/agents-core.toml` → `[tasks]`).
- **Only Vikha's work** goes into this list and into `Docs/Tasks/`. The shared hooks plugin is another project:
  its defects go into its own backlog, and work on it runs in a session started in its own folder.
- **Middle-level items** the owner can follow: one per hook when reviewing hooks, one per layer or step of a
  feature (domain, application, infrastructure, presentation), one per message to another agent; never one item
  for all of it, never one per file or method. Examples: «Docs: read Anthropic on X», «Rule: ...», «Hooks: check A
  and B», «Message <session>: ...».
- **The list is finished.** A question from the owner is answered and the open items go on in the same turn. Stop
  only when he says stop, wait or pause (the open items get `paused` with his words in their metadata and a
  subject starting "⏸ PAUSED") or an item waits on someone else (`waiting`, and a subject starting "⏳ WAITING ON
  <whom>"): he follows the list by its subjects. A wait on the owner is asked through AskUserQuestion with the exact
  command and where to type it. Held by agents-core's `keep_going` (Stop; `[tasks] keep_going`, `owner_asked`).

## Done means

1. The task's «Done when» holds, seen in the running app where it shows on the page. An agent working in
   the background checks the page with Playwright (its own browser, no one watching); an agent working with the owner
   uses the owner's Chrome through the Claude in Chrome plugin (`mcp__claude-in-chrome__*`), also for sites he is
   signed in to.
2. `bash scripts/quality.sh`: every stage green (each stage's log in `.quality-reports/`). A full green run records
   the tree it checked; the commit gate (`.claude/settings.json` and git's `.githooks/pre-commit` →
   `scripts/checks/commit_gate.py`) denies a `git commit` while the working tree differs from it and a `git push` while HEAD's tree is no tree a green run checked in any copy (worktrees included). Change
   anything after the run, run it again. Commit everything the run checked (the gate cannot see a partial commit).
3. A fix, or a change to existing behaviour, went through «Checking a fix» below, and the report names what it
   reached and what was checked.
4. Docs follow the code: `README.md`, `Docs/`, `apps/gantt/README.md`, these rules, when what they say changed.
   A task moved to `Done/`, added or changed: draw the roadmap again with
   `uv run python scripts/checks/roadmap.py write` (the stage `roadmap` fails otherwise).
5. One commit per task, pushed to `origin main` (this repository is the owner's, private). Never force-push, never
   rewrite history (enforced by `scripts/checks/history_guard.py`).
6. A branch is deleted as soon as it is merged, on GitHub too; only
   `main`, release-please's branch and branches with unmerged work stay.

A pull request is reviewed by Claude only when the owner says yes: after `gh pr create` the agent asks him through
AskUserQuestion, and on yes he types `/code-review ultra <PR#> --post`; an agent never starts a review
(agents-core's `pr_review`; what a review reads: `REVIEW.md`).

## Checking a fix

From software testing practice (ISTQB Certified Tester Foundation Level v4.0: impact analysis, confirmation and
regression testing, state transition, boundary value and equivalence partitioning, error guessing, test levels). A fix
that makes the reported case work and breaks the one next to it is not a fix.

1. **What it reaches (impact analysis), before the change.** The changed function's callers and the use cases above
   it, the other states of the same thing, the page parts and routes that show it, the data it reads and writes, and
   the action that undoes it. Ask the code graph (`graphify_callers`, `graphify_impact`) or grep; write the list in
   the session task list.
2. **The test first (confirmation).** A test at the lowest level that can see the defect (domain, then application,
   then interface, then the page: `architecture.md` §Tests) fails on the old code, then passes on the fix. It stays as
   the regression test, named for the behaviour, not the bug number.
3. **The way back (state transitions).** Every state the fix touches is entered and left again: collapse and expand,
   open and close, add and remove, sign in and out, a setting on and off. The control that leads out of a state stays
   visible and works in that state. A rule with states gets a table test of its transitions, including the ones that
   must be refused.
4. **The neighbours (regression).** Each place from step 1 still does what it did: its existing tests, and on the
   page the controls beside the changed one keep their place, size and action.
5. **The edges (boundary values, equivalence classes).** Empty, one, many; the first and last day, a month's end, a
   leap day, time zones; zero, a negative amount, the largest one; the longest name; a person without the right; the
   narrowest and widest screen, both themes and languages.
6. **The same mistake elsewhere (error guessing).** Search for the same pattern in other places; each hit is fixed in
   this change or becomes a task.
7. **Seen where it shows.** A fix that shows on the page is checked in the running app (Done means, 1): the fixed case
   and the way back, with a screenshot of each.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), in English, the task as scope:

- `<type>(<scope>)!: <subject>`: `feat(VK-16): the server answers its version`, `fix(VK-3): ...`, `docs: ...`,
  `chore: ...`. The scope is the task id (`VK-<n>`) when there is a task, else one lowercase word or none.
- Types: `feat` (a new capability: minor release), `fix`, `perf` (patch release), `refactor`, `test`, `docs`,
  `build`, `ci`, `chore`, `style`, `revert` (no release).
- The subject in lower case, no full stop; the first line at most 100 characters; a body after an empty line.
- A breaking change (a self-hoster must act: a new required setting, a manual or destructive migration, a removed
  route or MCP tool): `!` before the colon and a footer `BREAKING CHANGE: <what to do>` (`versioning.md`).
- Checked by `scripts/checks/commit_message.py`, three times: git's `commit-msg` hook (`.githooks/`, set up by
  `bash scripts/setup.sh`, so a person's commit is checked too), the agent's PreToolUse hook on `git commit`
  (`.claude/settings.json`), and GitHub Actions on every push and pull request (`.github/workflows/commits.yml`),
  because a local hook can be skipped. The hooks deny with the exact shape to write.
- release-please turns these messages into the next version and the changelog (`Docs/Stack.md` → Versions).

## Running it

- `supabase start --workdir apps/gantt` (the database, local Supabase; Studio at http://127.0.0.1:63223), then
  `cd apps/gantt && docker compose up -d --build` (OrbStack): https://vikha.local, http://127.0.0.1:63200. The
  server and the page reload by themselves on a change; rebuild only when a lock file changes. A change to
  `compose.yaml` reaches the running containers only after `docker compose up -d` (a container keeps the config it
  was created with).
- Development runs on the invented workspace only: `apps/gantt/.env` copied from `.env.example` points at
  `apps/gantt/seed/` and `.workspace/` (git ignores it), and `bash scripts/seed.sh` starts it and loads the seed. A
  team's own data lives in its copy's folder outside the repository, run from a released image (`deploy/README.md`).
  Never copy anything from a team's folders into git.

## Never

- Secrets, tokens, money records, payments files or database dumps in git.
- A company's, client's or person's real name in code, tests, docs or commit messages.
- Deleting data: the database is the owner's; migrations only add or move, with a way back.
- Deleting or moving, without the owner's yes, a file outside the repository or one git does not track: the shell
  guard asks him and names each target. A `.git` folder, the repository or a folder that holds it, a delete that
  takes a guard, an owner's file or a `.env`, and a target the guard cannot read (`rm "$f"`, `xargs rm`, git's
  pathspec magic `:/x`) are refused even with a yes. The usual way is still a move into
  `_to_delete/`, which he empties by hand.
- Writing to Jira unless the workspace's «both ways» setting is on and the use case is a board move.
