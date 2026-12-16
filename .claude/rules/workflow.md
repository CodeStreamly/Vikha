# How work is done

## Tasks

- `Docs/Tasks/Backlog/VK-<n> <title>.md` → when done, `git mv` to `Docs/Tasks/Done/` unchanged. No stages.
- Every task's issue on the GitHub board (CodeStreamly project 1) is a sub-issue of one epic: an issue of type
  Epic titled `Epic: <area>`. A task that fits no epic gets a new epic, never the nearest one.
- A new task is cut only from an agreed decision or a design record; anything else is a question to the owner.
- VK-15, then VK-16 come first (`Docs/Stack.md` → Order of work); the product tasks follow on the new stack.
- Parallel work: the main session hands each task to the `worker` subagent (`.claude/agents/worker.md`,
  `isolation: worktree`), which works in its own git worktree. Claude Code names it and calls
  `scripts/worktree_create.sh`, which makes `.claude/worktrees/<name>` on branch `worktree-<name>` and runs
  `bash scripts/setup.sh` there. A name is never reused before its branch is merged: Claude Code overwrites the
  branch `worktree-<name>` without checking. The main session gives each worker its board issue number in the
  brief; the tie between the work and the issue is the commit footer (every feat, fix or perf commit says
  `Refs #<n>`, the last one `Closes #<n>`; Commit messages, below). In its worktree an agent commits on its own branch through the gate and never
  pushes, merges or touches another branch; the app runs from the main copy only. The main session merges a
  branch after its green run, then removes the worktree with
  `git worktree remove .claude/worktrees/<name>` (no `--force`; the branch stays). Claude Code's own removal runs
  `scripts/worktree_remove.sh`, which removes a worktree only when its branch is merged and nothing in it is
  uncommitted.

## The session's task list

The owner follows the agent's work in Claude Code's task list (Ctrl+T); the task files above are the project's
work, this list is the session's. It is shared across sessions (`CLAUDE_CODE_TASK_LIST_ID=vikha` in
`.claude/settings.json`), so a new session finds the open items.

- Every ask of the owner becomes items before the work starts; the item worked on is `in_progress`, named in plain
  words by what it does. Middle-level items: one per step of a feature, never one per file.
- A question from the owner is answered and the open items go on in the same turn. Stop when he says stop, wait or
  pause, or when an item waits on someone else (a subject starting "⏳ WAITING ON <whom>").

## Done means

1. The task's «Done when» holds, seen in the running app where it shows on the page. An agent working in
   the background checks the page with Playwright (its own browser, no one watching); an agent working with the owner
   uses the owner's Chrome through the Claude in Chrome plugin (`mcp__claude-in-chrome__*`), also for sites he is
   signed in to.
2. `bash scripts/quality.sh`: every stage green (each stage's log in `.quality-reports/`). A full green run records
   the tree it checked; the commit gate (`.claude/settings.json` and git's `.githooks/pre-commit` →
   `scripts/checks/commit_gate.py`) denies a `git commit` while the working tree differs from it and a `git push` while HEAD's tree is no tree a green run checked in any copy (worktrees included). Change
   anything after the run, run it again. Commit everything the run checked (the gate cannot see a partial commit).
3. Docs follow the code: `README.md`, `Docs/`, `apps/gantt/README.md`, these rules, when what they say changed.
   A task moved to `Done/`, added or changed: draw the roadmap again with
   `uv run python scripts/checks/roadmap.py write` (the stage `roadmap` fails otherwise).
4. One commit per task, pushed to `origin main` (this repository is the owner's, private). Never force-push, never
   rewrite history (enforced by `scripts/checks/history_guard.py`).

A pull request is reviewed by Claude only when the owner says yes: after `gh pr create` the agent asks him through
AskUserQuestion, and on yes he types `/code-review ultra <PR#> --post`; an agent never starts a review
(what a review reads: `REVIEW.md`).

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), in English, the task as scope:

- `<type>(<scope>)!: <subject>`: `feat(VK-16): the server answers its version`, `fix(VK-3): ...`, `docs: ...`,
  `chore: ...`. The scope is the task id (`VK-<n>`) when there is a task, else one lowercase word or none.
- Types: `feat` (a new capability: minor release), `fix`, `perf` (patch release), `refactor`, `test`, `docs`,
  `build`, `ci`, `chore`, `style`, `revert` (no release).
- The subject in lower case, no full stop; the first line at most 100 characters; a body after an empty line.
- A breaking change (a self-hoster must act: a new required setting, a manual or destructive migration, a removed
  route or MCP tool): `!` before the colon and a footer `BREAKING CHANGE: <what to do>` (`versioning.md`).
- A `feat`, `fix` or `perf` commit names its issue on the GitHub board in a footer line: `Refs #<n>` while the work
  goes on, `Closes #<n>` on the last commit of the issue (`Fixes #<n>` and `Resolves #<n>` also pass); GitHub closes
  the issue when that commit reaches `main`. Other types and a pull request's title need none.
- Checked by `scripts/checks/commit_message.py`, three times: git's `commit-msg` hook (`.githooks/`, set up by
  `bash scripts/setup.sh`, so a person's commit is checked too), the agent's PreToolUse hook on `git commit`
  (`.claude/settings.json`), and GitHub Actions on every push and pull request (`.github/workflows/commits.yml`),
  because a local hook can be skipped. The hooks deny with the exact shape to write.
- release-please turns these messages into the next version and the changelog (`Docs/Stack.md` → Versions).

## Running it

- `supabase start --workdir apps/gantt` (the database, local Supabase; Studio at http://127.0.0.1:63223), then
  `cd apps/gantt && docker compose up -d --build` (OrbStack): https://vikha.local, the one address to open
  (`127.0.0.1:63200` is for scripts and checks; OrbStack's automatic `<service>.vikha-dev.orb.local` names are not
  addresses of the app). A team's copy opens at `https://<VIKHA_DOMAIN>` (`deploy/README.md`). The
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
