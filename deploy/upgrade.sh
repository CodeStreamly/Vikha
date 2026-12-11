#!/usr/bin/env bash
# Moves a team's copy (deploy/compose.yaml) to another released version, in one command (VK-40):
#   1. pulls ghcr.io/codestreamly/vikha:<version>; a failed pull changes nothing;
#   2. stops the app and dumps its schema into the copy's backups/ (gantt-<time>-before-<version>.dump);
#   3. starts the new image (its migrations run at start) and waits for /health to answer `ok` with that version;
#   4. on success writes VIKHA_VERSION=<version> into the folder's .env; on a failure stops the new image, loads the
#      dump back into an emptied `public` (scripts/backups.sh, as scripts/restore.sh loads one) and starts the
#      previous image again, which .env still names.
# Read the release's notes before: a breaking release says what to do by hand first (Docs/Stack.md → Versions).
#
#   bash <vikha>/deploy/upgrade.sh <version> [<the copy's folder>, the current one by default]
set -euo pipefail

DEPLOY="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/backups.sh
source "${DEPLOY}/../scripts/backups.sh"
WAIT_SECONDS="${VIKHA_UPGRADE_WAIT:-120}"
RELEASES="https://github.com/codestreamly/vikha/releases/tag/vikha-v"

if [[ $# -lt 1 || ! "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]]; then
  echo "usage: bash deploy/upgrade.sh <version, e.g. 0.5.0> [<the copy's folder>]" >&2
  exit 2
fi
VERSION="$1"
FOLDER="$(cd "${2:-.}" && pwd)"

# docker compose over the copy: its folder is the project directory, the compose file is this checkout's.
compose() {
  docker compose --project-directory "${FOLDER}" --file "${DEPLOY}/compose.yaml" "$@"
}

# The value of one key in the copy's .env, quotes taken off; empty when the key is missing.
env_value() {
  local line value
  line="$(grep -E "^[[:space:]]*$1=" "${FOLDER}/.env" | tail -n 1 || true)"
  value="${line#*=}"
  value="${value%\"}" value="${value#\"}" value="${value%\'}" value="${value#\'}"
  printf '%s\n' "${value}"
}

# Whether /health answers `ok` with the given version within WAIT_SECONDS.
healthy() {
  local answer _
  for _ in $(seq "${WAIT_SECONDS}"); do
    answer="$(curl --silent --fail --max-time 2 "http://127.0.0.1:${PORT}/health" || true)"
    if [[ "${answer}" == *'"status":"ok"'* && "${answer}" == *"\"version\":\"$1\""* ]]; then return 0; fi
    sleep 1
  done
  echo "upgrade: /health did not answer ok with version $1 in ${WAIT_SECONDS}s; it last said: ${answer:-nothing}" >&2
  return 1
}

# The app's schema dumped into backups/ by the copy's backup service; prints the dump's path on this machine.
take_dump() {
  local name
  name="gantt-$(date +%Y-%m-%d-%H%M%S)-before-${VERSION}.dump"
  compose exec -T backup pg_dump --format=custom --schema=public --file="/backups/${name}" >&2
  if [[ ! -s "${FOLDER}/backups/${name}" ]]; then
    echo "upgrade: the dump ${name} is not in ${FOLDER}/backups; nothing was changed" >&2
    return 1
  fi
  printf '%s\n' "${FOLDER}/backups/${name}"
}

# VIKHA_VERSION in the copy's .env set to the new version, every other line kept.
record_version() {
  sed "s/^VIKHA_VERSION=.*/VIKHA_VERSION=${VERSION}/" "${FOLDER}/.env" > "${FOLDER}/.env.upgrade"
  mv "${FOLDER}/.env.upgrade" "${FOLDER}/.env"
}

# The dump loaded back into an emptied `public` (as the app's role), then the previous image started again.
roll_back() {
  local dump="$1" db
  echo "upgrade: going back to ${PREVIOUS} and the dump ${dump##*/}" >&2
  compose stop gantt
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  db="$(compose ps -q db)"
  docker exec "${db}" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -c "DROP SCHEMA public CASCADE;
    CREATE SCHEMA public AUTHORIZATION pg_database_owner; GRANT USAGE ON SCHEMA public TO PUBLIC;
    GRANT USAGE, CREATE ON SCHEMA public TO vikha;"
  restore_into "${db}" "${dump}" postgres --role=vikha
  compose up -d gantt
  healthy "${PREVIOUS}"
}

# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
PREVIOUS="$(env_value VIKHA_VERSION)"
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
PORT="$(env_value VIKHA_PORT)"
PORT="${PORT:-63300}"
if [[ -z "${PREVIOUS}" ]]; then
  echo "upgrade: ${FOLDER}/.env names no VIKHA_VERSION: is this a copy's folder? (deploy/README.md)" >&2
  exit 1
fi
if [[ "${PREVIOUS}" == "${VERSION}" ]]; then
  echo "upgrade: the copy already runs ${VERSION}"
  exit 0
fi

echo "upgrade: ${PREVIOUS} -> ${VERSION}; the release's notes: ${RELEASES}${VERSION}"
VIKHA_VERSION="${VERSION}" compose pull gantt
compose up -d --wait db backup
compose stop gantt
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
dump="$(take_dump)"
echo "upgrade: dumped the app's schema to ${dump}"
# shellcheck disable=SC2310 # a failure here is the branch taken: it leads to the way back
if VIKHA_VERSION="${VERSION}" compose up -d gantt && healthy "${VERSION}"; then
  record_version
  echo "upgrade: the copy runs ${VERSION} at http://127.0.0.1:${PORT}"
  exit 0
fi
roll_back "${dump}"
echo "upgrade: ${VERSION} did not start; the copy runs ${PREVIOUS} again, on the data of ${dump##*/}" >&2
exit 1
