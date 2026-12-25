#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The install bundle of a release, and the head of its notes (the release workflow attaches both to the GitHub
# release, .github/workflows/release.yml):
#   <out>/vikha-deploy-<version>.tar.gz   compose.yaml, upgrade.sh, the four install scripts, backups.sh,
#                                         .env.example and INSTALL.md, flat, with the version written into
#                                         .env.example and install-vikha.sh (INSTALL.md names no version: an agent
#                                         reads it in the repository too) and upgrade-manifest.json
#   <out>/install-vikha.sh                the bundle's, on its own: INSTALL.md's one line downloads it, and it downloads
#                                         the bundle of the same version
#   <out>/upgrade-manifest.json           every upgrade file of deploy/upgrades/ joined, {"releases": [...]}: what
#                                         upgrade.sh asks the new image to plan from (.claude/rules/versioning/)
#   <out>/notes-head-<version>.md         how to install or update a copy, put before the changelog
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

cp "${ROOT}/deploy/compose.yaml" "${ROOT}/deploy/upgrade.sh" "${ROOT}/deploy/install-checks.sh" \
  "${ROOT}/deploy/install-from.sh" "${ROOT}/deploy/install.sh" "${ROOT}/deploy/INSTALL.md" "${STAGE}/"
cp "${ROOT}/scripts/backups.sh" "${STAGE}/backups.sh"
for name in .env.example install-vikha.sh; do
  sed "s/@VERSION@/${VERSION}/g" "${ROOT}/deploy/${name}" > "${STAGE}/${name}"
done
chmod 755 "${STAGE}/upgrade.sh" "${STAGE}/install-vikha.sh" "${STAGE}/install.sh"
cp "${STAGE}/install-vikha.sh" "${OUT}/"
separator=''
{
  printf '{"releases":['
  for file in "${ROOT}"/deploy/upgrades/*.json; do printf '%s' "${separator}" && cat "${file}" && separator=','; done
  printf ']}\n'
} > "${OUT}/upgrade-manifest.json"
cp "${OUT}/upgrade-manifest.json" "${STAGE}/"
# COPYFILE_DISABLE keeps macOS's tar from adding its ._ metadata files; GNU tar ignores it.
COPYFILE_DISABLE=1 tar -czf "${OUT}/vikha-deploy-${VERSION}.tar.gz" -C "${STAGE}" \
  compose.yaml upgrade.sh install-vikha.sh install-checks.sh install-from.sh install.sh backups.sh .env.example INSTALL.md \
  upgrade-manifest.json

cat > "${OUT}/notes-head-${VERSION}.md" <<NOTES
**Install** on a machine with Docker: one line, in
[INSTALL.md](https://github.com/codestreamly/vikha/blob/main/deploy/INSTALL.md#install).

**Update** a copy: Settings → Updates → «Update to ${VERSION}», or in its folder:

\`\`\`sh
bash upgrade.sh ${VERSION}
\`\`\`

NOTES
echo "bundle: ${OUT}/vikha-deploy-${VERSION}.tar.gz, install-vikha.sh, upgrade-manifest.json and notes-head-${VERSION}.md"
