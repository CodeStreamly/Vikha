#!/usr/bin/env bash
# Claude Code's WorktreeCreate hook (.claude/settings.json): a new worktree that is ready to work in.
#
# Claude Code calls it for `claude --worktree <name>` and for a subagent with `isolation: worktree`; the hook replaces
# Claude Code's own `git worktree add`, so it makes the worktree the same way (.claude/worktrees/<name>, branch
# worktree-<name>, from HEAD), then runs `bash scripts/setup.sh` in it: the hooks need the repository's .venv and the
# packages their node_modules, and fail closed until they are there. The git-ignored apps/gantt/.env is copied (it
# only points at folders outside the repository). The last line of stdout is the path, as the hook contract asks;
# everything else goes to stderr. Removal is Claude Code's own (git worktree remove); the branch stays for the merge.
#
#   echo '{"name": "vk-38"}' | bash scripts/worktree_create.sh
set -euo pipefail

name="$(python3 -c 'import json, re, sys; print(re.sub(r"[^a-z0-9-]+", "-", str(json.load(sys.stdin).get("name", "")).lower()).strip("-"))')"
if [[ -z "${name}" ]]; then
  echo "worktree_create: the hook input has no usable name" >&2
  exit 1
fi
root="$(git rev-parse --show-toplevel)"
dir="${root}/.claude/worktrees/${name}"
if [[ ! -d "${dir}" ]]; then
  git -C "${root}" worktree add -b "worktree-${name}" "${dir}" HEAD >&2
fi
if [[ -f "${root}/apps/gantt/.env" && ! -f "${dir}/apps/gantt/.env" ]]; then
  cp "${root}/apps/gantt/.env" "${dir}/apps/gantt/.env"
fi
(cd "${dir}" && bash scripts/setup.sh) >&2
echo "${dir}"
