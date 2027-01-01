#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Sets up a fresh checkout, once: the Python and Node dependencies, and git's hooks. The Node to have is the official
# build of the release .node-version names: the gate runs on no other.
#
# git's hooks live in .githooks/ (tracked, so everyone gets the same ones); git reads them only once core.hooksPath
# points there, which a clone cannot do by itself. .githooks/pre-commit takes only the green tree (commit_gate.py), .githooks/pre-push sends only green trees (push_gate.py) and .githooks/commit-msg checks every commit message
# (scripts/checks/commit_message.py). Safe to run again.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT}"

# Written only when it differs: worktrees share .git/config, and two made at once would race on its lock.
if [[ "$(git config core.hooksPath || true)" != ".githooks" ]]; then
  git config core.hooksPath .githooks
fi
echo "git hooks: core.hooksPath = .githooks (pre-commit takes only the green tree, pre-push sends only green trees, commit-msg checks every message)"
uv sync --all-packages --all-groups   # every app and package, and the checks; a plain `uv sync` would remove them
pnpm install
echo "Set up. Run the gate, on Node $(< .node-version), with: bash scripts/quality.sh"
