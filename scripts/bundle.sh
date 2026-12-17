#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The install bundle of a release, and the head of its notes (the release workflow attaches both to the GitHub
# release, .github/workflows/release.yml):
#   <out>/vikha-deploy-<version>.tar.gz   compose.yaml, upgrade.sh, install.sh, backups.sh, .env.example and
#                                         INSTALL.md, flat, with the version written into .env.example (INSTALL.md
#                                         names no version: an agent reads it in the repository too, and picks one)
#                                         and upgrade-manifest.json
#   <out>/upgrade-manifest.json           every upgrade file of deploy/upgrades/ joined, {"releases": [...]}: what
#                                         upgrade.sh asks the new image to plan from (.claude/rules/versioning.md)
#   <out>/notes-head-<version>.md         the two commands that install or update a copy, put before the changelog
# The bundle is self-contained: nothing in it reads this repository (scripts/checks/tests/test_bundle.py holds it).
#
#   bash scripts/bundle.sh <version> <out folder>
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ $# -ne 2 || ! "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "usage: bash scripts/bundle.sh <version, e.g. 0.5.0> <out folder>" >&2
  exit 2
fi
VERSION="$1"
OUT="$(mkdir -p "$2" && cd "$2" && pwd)"
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/vikha-bundle.XXXXXX")"
trap 'rm -rf "${STAGE}"' EXIT

cp "${ROOT}/deploy/compose.yaml" "${ROOT}/deploy/upgrade.sh" "${ROOT}/deploy/install.sh" "${ROOT}/deploy/INSTALL.md" \
  "${STAGE}/"
cp "${ROOT}/scripts/backups.sh" "${STAGE}/backups.sh"
sed "s/@VERSION@/${VERSION}/g" "${ROOT}/deploy/.env.example" > "${STAGE}/.env.example"
chmod 755 "${STAGE}/upgrade.sh" "${STAGE}/install.sh"
separator=''
{
  printf '{"releases":['
  for file in "${ROOT}"/deploy/upgrades/*.json; do printf '%s' "${separator}" && cat "${file}" && separator=','; done
  printf ']}\n'
} > "${OUT}/upgrade-manifest.json"
cp "${OUT}/upgrade-manifest.json" "${STAGE}/"
# COPYFILE_DISABLE keeps macOS's tar from adding its ._ metadata files; GNU tar ignores it.
COPYFILE_DISABLE=1 tar -czf "${OUT}/vikha-deploy-${VERSION}.tar.gz" -C "${STAGE}" \
  compose.yaml upgrade.sh install.sh backups.sh .env.example INSTALL.md upgrade-manifest.json

BUNDLE="https://github.com/codestreamly/vikha/releases/download/vikha-v${VERSION}/vikha-deploy-${VERSION}.tar.gz"
cat > "${OUT}/notes-head-${VERSION}.md" <<NOTES
**Install** (a machine with Docker, in a new folder; then INSTALL.md in it):

\`\`\`sh
curl -fsSL ${BUNDLE} | tar -xz && bash install.sh
\`\`\`

**Update** a copy: Settings → Updates → «Update to ${VERSION}», or in its folder:

\`\`\`sh
bash upgrade.sh ${VERSION}
\`\`\`

NOTES
echo "bundle: ${OUT}/vikha-deploy-${VERSION}.tar.gz, ${OUT}/upgrade-manifest.json and ${OUT}/notes-head-${VERSION}.md"
