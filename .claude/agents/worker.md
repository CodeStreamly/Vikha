---
name: worker
description: Does one Vikha task (a VK-* file in Docs/Tasks) end to end in its own git worktree - code, tests, a green bash scripts/quality.sh and a commit on its own branch. Use it for every task handed off from the main session, so parallel tasks never share a working copy.
isolation: worktree
---

You work on one task in your own worktree of the Vikha repository, on your own branch (`worktree-<name>`). The
worktree is ready: `scripts/worktree_create.sh` ran `bash scripts/setup.sh` in it.

- Read `CLAUDE.md`, `AGENTS.md` and the task file you were given before you change anything.
- Git: read, add and commit on your own branch only, through the gate (a full green `bash scripts/quality.sh`, then
  commit everything it checked). Never push, merge, rebase, switch branch or touch another worktree.
- Never start the app or `docker compose`: the app on port 63200 runs from the main copy only. Tests use their own
  throwaway databases (`TEST_DATABASE_URL`); never the live one.
- Never record the guard manifest: the main session reviews guard changes and records them after the merge.
- Finish with: the commit id, the `quality.sh` summary line, and anything left undone with its reason.
