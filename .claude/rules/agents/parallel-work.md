# One task, one agent, one copy of the repository

- One task, one agent, one copy of the repository: a worktree on the Mac, a cloud session in the cloud. Two agents
  never share a working copy.
- Tasks that do not depend on each other run at the same time, each with its own agent. A task that needs another
  waits on it through the issue's `blocked by` (`workflow/tasks.md`), never by an agent watching another.
- Tasks that change the same files (a lock file, a shared config, the same rule) go to one agent, one after the
  other; the open pull requests are the list of who works on what.
- A piece of work is finished when its result is in: the commit is on `main`, the pull request merged, the owner
  accepted the document. Handing it over is not finishing it, so its task, and the thread or session that carries it,
  stays open until then.
- A second session that did not write the change is the independent reviewer; the one that wrote it is not.

## Worktrees on the Mac

On the owner's Mac, the main session hands each task to the `worker` subagent (`.claude/agents/worker.md`,
`isolation: worktree`), which works in its own git worktree. Claude Code names it and calls
`scripts/worktree_create.sh`, which makes `.claude/worktrees/<name>` on branch `worktree-<name>` and runs
`bash scripts/setup.sh` there. A name is never reused before its branch is merged: Claude Code overwrites the
branch `worktree-<name>` without checking. The main session gives each worker its board issue number in the
brief; the tie between the work and the issue is the commit footer (every feat, fix or perf commit says
`Refs #<n>`, the last one `Closes #<n>`; `workflow/commit-messages.md`). In its worktree an agent changes files and
checks them with the stages' own commands, and never commits, pushes, merges or touches another branch: the gate
runs only in the main copy (`scripts/checks/sandbox_exit_guard.py`), and so does the app. The main session brings
the worktree's changes into the main copy (`git -C .claude/worktrees/<name> diff HEAD --binary`, then `git apply`),
runs the gate, commits and pushes them. The worktree then holds uncommitted changes, so Claude Code keeps it
(`scripts/worktree_remove.sh` removes a worktree only when its branch is merged and nothing in it is uncommitted),
and the sandbox keeps `.git/worktrees` read-only: the main session removes it with
`.venv/bin/python scripts/checks/worktree_done.py <name> <commit>...`, which removes the worktree and its branch only
when every file it changed is in `origin/main` as it is, or was changed or written as it is by one of the commits
named, the pushed commits that brought the work in with the main session's fixes (each a plain commit made after the
worktree left `main`; with none named, only files as they are count), and otherwise keeps it and names the files not
pushed yet.
