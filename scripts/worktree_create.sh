#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Claude Code's WorktreeCreate hook (.claude/settings.json): a new worktree that is ready to work in.
#
# Claude Code calls it for the `worker` subagent (`isolation: worktree`), the only way work gets a worktree: the main
# session hands each task to a worker and gives it the card's key in the brief. The hook gets only the name
# Claude Code generated, no key, so it refuses nothing: the tie between the work and its card is the commit footer
# (every feat or perf commit, and a fix of a card, says `Refs VH-<n>`, the last one `Closes VH-<n>`), held by
# scripts/checks/commit_message.py. A name is never reused before its branch is merged: Claude Code overwrites the
# branch worktree-<name> without checking. The hook replaces Claude Code's own `git worktree add`, so it makes the
# worktree the same way (.claude/worktrees/<name>, branch
# worktree-<name>, from HEAD), then runs `bash scripts/setup.sh` in it: the hooks need the repository's .venv and the
# packages their node_modules, and fail closed until they are there. The git-ignored apps/gantt/.env is copied, its
# folders in the git-ignored .workspace pointed at the main copy's (a worktree has none, so the restore stage would
# find no dumps); a folder set elsewhere stays as written. The last line of stdout is the path, as the
# hook contract asks; everything else goes to stderr. Its pair, scripts/worktree_remove.sh, removes a worktree once its branch is merged.
#
#   echo '{"name": "vk-38"}' | bash scripts/worktree_create.sh
set -euo pipefail

name="$(python3 -I -c 'import json, re, sys; print(re.sub(r"[^a-z0-9-]+", "-", str(json.load(sys.stdin).get("name", "")).lower()).strip("-"))')"
if [[ -z "${name}" ]]; then
  echo "worktree_create: the hook input has no usable name" >&2
  exit 1
fi
here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
root="${CLAUDE_PROJECT_DIR:-${here}}"  # the project, wherever the session's own folder is
dir="${root}/.claude/worktrees/${name}"
if [[ ! -d "${dir}" ]]; then
  # git told the copy's folders (scripts/checks/git_copies.py)
  "${here}/.venv/bin/python" "${here}/scripts/checks/git_copies.py" "${root}" worktree add -b "worktree-${name}" "${dir}" HEAD >&2
fi
if [[ -f "${root}/apps/gantt/.env" && ! -f "${dir}/apps/gantt/.env" ]]; then
  sed -E "s#=\./\.workspace/#=${root}/apps/gantt/.workspace/#" "${root}/apps/gantt/.env" >"${dir}/apps/gantt/.env"
fi
(cd "${dir}" && bash scripts/setup.sh) >&2
echo "${dir}"
