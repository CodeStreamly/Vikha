---
name: bring-in-a-worktree
description: On the owner's Mac, hand a Vikha task to the worker subagent in its own git worktree, bring its changes into the main copy, gate, commit, push and remove the worktree. Use when the main session runs tasks in parallel.
---

# Worktrees on the Mac

On the owner's Mac, a card the main session does not write itself (`workflow/finish-before-starting.md`) goes to the
`worker` subagent (`.claude/agents/worker.md`, `isolation: worktree`), which works in its own git worktree.

1. **The worktree.** Claude Code names it and calls `scripts/worktree_create.sh`, which makes
   `.claude/worktrees/<name>` on branch `worktree-<name>` and runs `bash scripts/setup.sh` there. A name is never
   reused before its branch is merged: Claude Code overwrites the branch `worktree-<name>` without checking.
2. **The brief stands on its own**: the task's card, its key (`VH-<n>`) and its text, since a worker opens no
   card; what it may change and what it leaves alone; the outside facts the work needs (`agents/context7.md`); and that
   its report follows `.claude/agents/worker.md`. A helper that only reads gets `model: sonnet`, `effort: medium` and a task that says to change nothing
   (`agents/parallel-work.md`). A worker runs at medium effort, raised for one task only when its result shows the
   need. A helper sees nothing of this session, so the brief also says:
   - the goal, and what is seen when it is done: the criteria, the test that fails today;
   - the files to start from and what was already found out, so that it is not looked for again;
   - what comes back: a short report, long output left in a file.

   One task a helper, small enough to end whole with its tests and its page in `Docs/Product/`. **A mend found later goes
   to a fresh helper** with a short brief: one that worked long reads all of its context again when it is woken.
   Several run at once only when none needs another's result. A **workflow** (ultracode) is for what one helper cannot
   hold: a search through the whole code, the same change in many files, findings to be cross-checked; under ten agents,
   on a small part first. The **reviewer** gets the change and the criteria, only reads, and looks for wrong behaviour,
   never for style: asked for remarks in general, it always finds some.

3. **In its worktree** an agent changes files and checks them with the stages' own commands, and never commits,
   pushes, merges or touches another branch: the gate runs only in the main copy
   (`scripts/checks/sandbox_exit_guard.py`), and so does the app. The tie between the work and the card is the
   commit footer (`Refs VH-<n>`, in the last commit `Closes VH-<n>`; `workflow/commit-messages.md`).
4. **Bring it in.** The main session brings the worktree's changes into the main copy
   (`git -C .claude/worktrees/<name> diff HEAD --binary`, then `git apply`; a guard file,
   `scripts/checks/guarded.py` → `GUARDS`, is left out with `--exclude` and changed with the Edit tool, since the
   sandbox lets no shell command write it), runs the gate, commits and pushes them, then sets the card to Done (the
   skill `move-a-task`).
5. **Remove it.** The worktree then holds uncommitted changes, so Claude Code keeps it (`scripts/worktree_remove.sh`
   removes a worktree only when its branch is merged and nothing in it is uncommitted), and the sandbox keeps
   `.git/worktrees` read-only: the main session removes it with
   `.venv/bin/python scripts/checks/worktree_done.py <name> <commit>...`, which removes the worktree and its branch
   only when every file it changed is in `origin/main` as it is, or was changed or written as it is by one of the
   commits named, the pushed commits that brought the work in with the main session's fixes (each a plain commit made
   after the worktree left `main`; with none named, only files as they are count), and otherwise keeps it and names
   the files not pushed yet. Work thrown away on purpose has its night branch marked with
   `git update-ref refs/dropped/night/<date>/<name> <commit>`, and the clean-up after a release takes both.
