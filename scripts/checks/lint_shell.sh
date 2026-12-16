#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Lints every shell script git tracks or would add, at shellcheck's strictest setting (stage lint:shell).
#
# Shell is the one language here no other gate reads, and the gate itself (scripts/quality.sh) is shell.
# `--enable=all` turns on the optional checks, which are off by default and which `--severity` does not reach:
# braces on every expansion, `[[ ]]` over `[ ]`, an exit code masked inside a substitution. `--external-sources`
# with `--source-path=SCRIPTDIR` resolves a sourced file beside the script that sources it.
#
# No file is left out. A finding is fixed, or silenced on its line with `# shellcheck disable=SCxxxx` and the
# reason beside it; never by an exclusion here.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# The list comes from git (tracked, and new files .gitignore does not hide), NUL-separated so no name splits: every
# `*.sh`, and git's hooks in .githooks/, which have no extension.
# Counted first: an empty list must fail, not read as a clean run.
count=$(git ls-files -z --cached --others --exclude-standard -- '*.sh' '.githooks/*' | tr -dc '\0' | wc -c | tr -d ' ')
if [[ "${count}" -eq 0 ]]; then
  echo "lint:shell: git lists no shell script; check the pattern" >&2
  exit 1
fi

echo "lint:shell: ${count} scripts, every optional check on, severity style"
git ls-files -z --cached --others --exclude-standard -- '*.sh' '.githooks/*' | xargs -0 shellcheck \
  --external-sources \
  --source-path=SCRIPTDIR \
  --enable=all \
  --severity=style \
  --format=gcc
