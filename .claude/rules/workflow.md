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
   test, delete or slip past a check) is fixed and reviewed again; a relaxation that removes a false refusal is
   kept, with its reason and test row in the changelog. At most two review rounds per batch, the second only over
   the first round's fixes: a hole the second round finds in a change is closed either by a fix that only refuses
   more (fails closed, with its test row) or by taking that file back to its recorded version, never by a third
   round; a hole the recorded version already had becomes a task file, not a fix in this batch.
3. Once every verdict is in and no hole is left, the main agent asks the core's question (worded as the core's
   `guard_manifest.py check` prints it, listing every item of `guard_manifest.py items`) through AskUserQuestion
   with yes and no, saying in plain words in the owner's language, per file, what changed and the reviewer's verdict, each kept relaxation
   with its reason. The question check (`.claude/settings.json`, PreToolUse on AskUserQuestion) refuses one without
   the verdicts.
4. On his yes the main agent runs `python3 ~/Projects/CodeStreamly/Agents_Communications/core/hooks/guard_manifest.py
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
3. Docs follow the code: `README.md`, `Docs/`, `apps/gantt/README.md`, these rules, when what they say changed.
   A task moved to `Done/`, added or changed: draw the roadmap again with
   `uv run python scripts/checks/roadmap.py write` (the stage `roadmap` fails otherwise).
4. One commit per task, pushed to `origin main` (this repository is the owner's, private). Never force-push, never
   rewrite history (enforced by `scripts/checks/history_guard.py`).

A pull request is reviewed by Claude only when the owner says yes: after `gh pr create` the agent asks him through
AskUserQuestion, and on yes he types `/code-review ultra <PR#> --post`; an agent never starts a review
(agents-core's `pr_review`; what a review reads: `REVIEW.md`).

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
