#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Moves a team's copy (deploy/compose.yaml) to another released version, in one command (VK-40):
#   1. pulls ghcr.io/codestreamly/vikha:<version> (and <version>-updater for a copy with the updater), fetches the
#      release's bundle for a copy run from its folder's own files, and asks the new image for the plan: the steps of
#      the breaking releases since the copy's version (deploy/upgrades/), or the version to install first (#217);
#   2. stops the app and dumps its schema into the copy's backups/ (gantt-<time>-before-<version>.dump);
#   3. runs each planned step whose read-only check holds on the copy, then its verify; puts the bundle's files into
#      the folder (BUNDLE_FILES; never .env, secrets/ or the data), runs its install.sh, starts the new image (its
#      migrations run at start), waits for /health to answer `ok` with that version, runs the checks after the start;
#   4. on success writes VIKHA_VERSION=<version> into the folder's .env and has a one-off container recreate the
#      updater on <version>-updater (the updater cannot do it itself: stopping it would stop this script); on a
#      failure puts the old files back, loads the dump into an emptied `public` (scripts/backups.sh), starts the
#      previous image again, which .env still names, and ends with 4. A failure before 2 changes nothing (code 1).
# Each stage is announced by a line `upgrade: step download|backup|restart` the updater (the Settings button) shows.
#   bash upgrade.sh <version> [<the copy's folder>, the current one by default]     from the release's bundle
#   bash <vikha>/deploy/upgrade.sh <version> [<folder>]                             from a checkout
# VIKHA_COMPOSE_FILE names the compose file (the one beside this script by default); VIKHA_HEALTH_URL where /health
# answers (this machine's VIKHA_PORT by default); VIKHA_BUNDLE_URL where the release's bundle is (its GitHub release).
# A copy run from a checkout (its compose file outside the folder) takes no bundle: the checkout is its files.
set -euo pipefail

DEPLOY="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# backups.sh lies beside this script in the release's bundle and in the updater's image, in scripts/ in a checkout.
BACKUPS="${DEPLOY}/backups.sh"
[[ -f "${BACKUPS}" ]] || BACKUPS="${DEPLOY}/../scripts/backups.sh"
# shellcheck source=scripts/backups.sh
source "${BACKUPS}"
WAIT_SECONDS="${VIKHA_UPGRADE_WAIT:-120}"
IMAGE="ghcr.io/codestreamly/vikha"
RELEASES="https://github.com/codestreamly/vikha/releases/tag/vikha-v"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres)

if [[ $# -lt 1 || ! "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]]; then
  echo "usage: bash ${BASH_SOURCE[0]} <version, e.g. 0.5.0> [<the copy's folder>]" >&2
  exit 2
fi
VERSION="$1"
FOLDER="$(cd "${2:-.}" && pwd)"
# The copy's compose file: VIKHA_COMPOSE_FILE (the updater names the folder's), else the one beside this script.
COMPOSE_FILE="${VIKHA_COMPOSE_FILE:-${DEPLOY}/compose.yaml}"
# Where the app's /health answers: this machine's published port, or VIKHA_HEALTH_URL (the updater reaches the app
# on the copy's own network). The Host header names this machine, the only host the app answers besides its own.
HEALTH_URL="${VIKHA_HEALTH_URL:-}"
# The exit code after the copy went back to the previous version (the updater reads it as «rolled back»).
ROLLED_BACK=4
# The release's bundle (scripts/bundle.sh) and the files of it a copy's folder holds.
BUNDLE_URL="${VIKHA_BUNDLE_URL:-https://github.com/codestreamly/vikha/releases/download/vikha-v${VERSION}/vikha-deploy-${VERSION}.tar.gz}"
BUNDLE_FILES=(compose.yaml upgrade.sh install.sh backups.sh .env.example INSTALL.md)
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/vikha-upgrade.XXXXXX")"
trap 'rm -rf "${STAGE}"' EXIT

# docker compose over the copy: its folder is the project directory.
compose() {
  docker compose --project-directory "${FOLDER}" --file "${COMPOSE_FILE}" "$@"
}

# One line the updater reads as the step the upgrade is at: download, backup or restart.
step() { echo "upgrade: step $1"; }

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
    answer="$(curl --silent --fail --max-time 2 --header 'Host: 127.0.0.1' "${HEALTH_URL}" || true)"
    if [[ "${answer}" == *'"status":"ok"'* && "${answer}" == *"\"version\":\"$1\""* ]]; then return 0; fi
    sleep 1
  done
  echo "upgrade: /health did not answer ok with version $1 in ${WAIT_SECONDS}s; it last said: ${answer:-nothing}" >&2
  return 1
}

# The release's bundle fetched and unpacked into the stage's new/; nothing in the folder is touched.
fetch_bundle() {
  local name
  mkdir -p "${STAGE}/new" "${STAGE}/old"
  if ! curl --silent --fail --location --max-time 300 --output "${STAGE}/bundle.tar.gz" "${BUNDLE_URL}" ||
    ! tar -xzf "${STAGE}/bundle.tar.gz" -C "${STAGE}/new"; then
    echo "upgrade: could not fetch the release's bundle ${BUNDLE_URL}; nothing was changed" >&2
    return 1
  fi
  for name in "${BUNDLE_FILES[@]}" upgrade-manifest.json; do
    [[ -f "${STAGE}/new/${name}" ]] ||
      { echo "upgrade: the release's bundle lacks ${name}; nothing was changed" >&2 && return 1; }
  done
}

# The bundle's files from one folder put into the copy's, each by a rename: a running upgrade.sh keeps its own copy.
put_files() {
  local name
  for name in "${BUNDLE_FILES[@]}"; do
    [[ -f "$1/${name}" ]] || continue
    cp -p "$1/${name}" "${FOLDER}/.${name}.upgrade"
    mv "${FOLDER}/.${name}.upgrade" "${FOLDER}/${name}"
  done
}

# The release's upgrade manifest: the bundle's, or a checkout's upgrade files joined as scripts/bundle.sh joins them.
manifest() {
  local file separator=''
  if [[ "${IS_BUNDLED}" == true ]]; then cat "${STAGE}/new/upgrade-manifest.json"; return; fi
  printf '{"releases":['
  for file in "${DEPLOY}"/upgrades/*.json; do printf '%s' "${separator}" && cat "${file}" && separator=','; done
  printf ']}'
}

# The plan from the previous version to this one, from the new image (interface/upgradePlan.ts): NUL-ended fields.
plan() {
  local fields
  manifest > "${STAGE}/manifest.json"
  docker run --rm -i --network none "${IMAGE}:${VERSION}" node src/main.ts upgrade-plan "${PREVIOUS}" "${VERSION}" \
    < "${STAGE}/manifest.json" > "${STAGE}/plan" || { echo "upgrade: nothing was changed" >&2 && return 1; }
  fields="$(tr -cd '\0' < "${STAGE}/plan" | wc -c)"
  echo "upgrade: plan $((fields / 7)) steps and checks from the release's upgrade files"
}

# A step's command on the copy: in its folder (shell), or on its database, a check read-only and holding on `t`.
on_copy() {
  local answer
  if [[ "$2" == shell ]]; then (cd "${FOLDER}" && bash -c "$3" < /dev/null) >&2; return; fi
  if [[ "$1" == act ]]; then compose exec -T db "${PSQL[@]}" -c "$3" < /dev/null >&2; return; fi
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the answer is checked on the next line
  answer="$(compose exec -T -e PGOPTIONS='-c default_transaction_read_only=on' db "${PSQL[@]}" -tAc "$3" < /dev/null)"
  [[ "${answer}" == t ]]
}

# The plan's records of one kind: each runs where its check holds (none: always), then its action and its verify.
run_plan() {
  local kind id runs what check action verify
  while IFS= read -r -u 3 -d '' kind && IFS= read -r -u 3 -d '' id && IFS= read -r -u 3 -d '' runs &&
    IFS= read -r -u 3 -d '' what && IFS= read -r -u 3 -d '' check && IFS= read -r -u 3 -d '' action &&
    IFS= read -r -u 3 -d '' verify; do
    [[ "${kind}" == "$1" ]] || continue
    # shellcheck disable=SC2310 # a check that does not hold is its answer, not a failure
    [[ -z "${check}" ]] || on_copy check "${runs}" "${check}" || { echo "upgrade: ${id}: not needed" && continue; }
    echo "upgrade: ${id}: ${what}"
    # shellcheck disable=SC2310 # a failure is answered on the next line
    { [[ -z "${action}" ]] || on_copy act "${runs}" "${action}"; } && on_copy check "${runs}" "${verify}" && continue
    echo "upgrade: ${id} failed" >&2 && return 1
  done 3< "${STAGE}/plan"
}

# The folder's files kept in the stage's old/, the new ones put in, and the new install.sh run on the folder.
take_bundle() {
  local name
  for name in "${BUNDLE_FILES[@]}"; do
    [[ -f "${FOLDER}/${name}" ]] && cp -p "${FOLDER}/${name}" "${STAGE}/old/${name}"
  done
  put_files "${STAGE}/new"
  bash "${FOLDER}/install.sh" "${FOLDER}"
}

# The updater recreated on the version .env now names, from a one-off container of the new updater's image.
recreate_updater() {
  compose run --detach --rm --no-deps --entrypoint sh updater -c \
    "sleep 5; docker compose --project-directory ${FOLDER} --file ${COMPOSE_FILE} up -d --no-deps updater" > /dev/null
  echo "upgrade: the updater moves to ${VERSION}-updater in a few seconds"
}

# The app's schema dumped into backups/ by the copy's backup service; prints the dump's path on this machine.
take_dump() {
  local name
  name="gantt-$(date +%Y-%m-%d-%H%M%S)-before-${VERSION}.dump"
  compose exec -T backup pg_dump --format=custom --schema=public --file="/backups/${name}" >&2
  [[ -s "${FOLDER}/backups/${name}" ]] ||
    { echo "upgrade: the dump ${name} is not in ${FOLDER}/backups; nothing was changed" >&2 && return 1; }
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
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:${PORT}/health}"
# The one address a person opens: https://<VIKHA_DOMAIN>, the domain compose gives OrbStack (deploy/compose.yaml).
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
DOMAIN="$(env_value VIKHA_DOMAIN)"
DOMAIN="${DOMAIN:-vikha-team.local}"
if [[ -z "${PREVIOUS}" ]]; then
  echo "upgrade: ${FOLDER}/.env names no VIKHA_VERSION: is this a copy's folder? (deploy/README.md)" >&2
  exit 1
fi
if [[ "${PREVIOUS}" == "${VERSION}" ]]; then
  echo "upgrade: the copy already runs ${VERSION}"
  exit 0
fi
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
PROFILES="$(env_value COMPOSE_PROFILES)"
SERVICES=(gantt)
[[ ",${PROFILES}," == *,updater,* ]] && SERVICES+=(updater)
IS_BUNDLED=false
[[ "${COMPOSE_FILE}" == "${FOLDER}/compose.yaml" ]] && IS_BUNDLED=true

echo "upgrade: ${PREVIOUS} -> ${VERSION}; the release's notes: ${RELEASES}${VERSION}"
step download
VIKHA_VERSION="${VERSION}" compose pull "${SERVICES[@]}"
if [[ "${IS_BUNDLED}" == true ]]; then fetch_bundle; fi
plan
step backup
compose up -d --wait db backup
compose stop gantt
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
dump="$(take_dump)"
echo "upgrade: dumped the app's schema to ${dump}"
step restart
# shellcheck disable=SC2310 # a failure here is the branch taken: it leads to the way back
if run_plan step && { [[ "${IS_BUNDLED}" != true ]] || take_bundle; } &&
  VIKHA_VERSION="${VERSION}" compose up -d gantt && healthy "${VERSION}" && run_plan check; then
  record_version
  if [[ "${SERVICES[*]}" == *updater* ]]; then recreate_updater; fi
  echo "upgrade: the copy runs ${VERSION}; open https://${DOMAIN}"
  exit 0
fi
if [[ "${IS_BUNDLED}" == true ]]; then put_files "${STAGE}/old"; fi
roll_back "${dump}"
echo "upgrade: ${VERSION} did not start; the copy runs ${PREVIOUS} again, on the data of ${dump##*/}" >&2
exit "${ROLLED_BACK}"
