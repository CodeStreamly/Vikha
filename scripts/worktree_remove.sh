#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Claude Code's WorktreeRemove hook (.claude/settings.json), the pair of worktree_create.sh: a WorktreeCreate hook
# replaces Claude Code's own git cleanup, so without this one no agent worktree is ever removed (the hooks docs).
#
# It removes a worktree under .claude/worktrees/ only when its branch is merged into main and nothing in it is
# uncommitted, with `git worktree remove` (no --force: git itself refuses a worktree that holds work); the branch
# stays. Otherwise it keeps the worktree, says why on stderr and exits 0: the main session merges the branch, then
# removes the worktree the same way (.claude/rules/workflow.md).
#
#   echo '{"worktree_path": "/abs/.claude/worktrees/vk-38"}' | bash scripts/worktree_remove.sh
set -euo pipefail

dir="$(python3 -c 'import json, sys; print(json.load(sys.stdin).get("worktree_path", ""))')"
if [[ ! -d "${dir}" ]]; then
  exit 0
fi
common="$(git -C "${dir}" rev-parse --path-format=absolute --git-common-dir)"
root="$(dirname "${common}")"
case "${dir}" in
  "${root}/.claude/worktrees/"?*) ;;
  *)
    echo "worktree_remove: ${dir} is not an agent worktree under ${root}/.claude/worktrees; kept" >&2
    exit 0
    ;;
esac
unsaved="$(git -C "${dir}" status --porcelain)"
if [[ -n "${unsaved}" ]]; then
  echo "worktree_remove: ${dir} holds uncommitted work; kept" >&2
  exit 0
fi
branch="$(git -C "${dir}" branch --show-current)"
if ! git -C "${dir}" merge-base --is-ancestor HEAD main; then
  echo "worktree_remove: ${branch} is not merged into main; ${dir} kept for the merge" >&2
  exit 0
fi
git -C "${root}" worktree remove "${dir}" >&2
echo "worktree_remove: ${dir} removed; its branch stays" >&2
