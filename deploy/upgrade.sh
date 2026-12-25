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
# A copy run from a checkout (its compose file outside the folder) takes no bundle: the checkout is its files,
# and its install.sh only names the address the copy keeps (#683).
# A copy run from its folder is started with the files Compose takes there by itself, the team's compose.override.yaml
# over compose.yaml (#401); a compose.yaml the team edited is kept beside the new one and named.
# An edge build (#374), `edge-<short commit>`, has no GitHub release: its bundle comes from its own updater image
# (/app/deploy/bundle, apps/gantt/Dockerfile), it answers /health with its commit as `build`, and its plan takes every
# upgrade file newer than the copy's product version (each step still runs only where its own check holds).
# A copy on an image built on its own machine (`local`, scripts/checks/try_in_copy.py, #400) goes back to a release or an
# edge build the same way: what it was built from is in its image's version label, as an edge build's is. From a build
# that is no release, a release not newer than the version it was built from is refused before anything changes.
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
COMMITS="https://github.com/codestreamly/vikha/commit/"
EDGE='^edge-([0-9a-f]{7,40})$'
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres)

if [[ $# -lt 1 || ! ("$1" =~ ${RELEASE} || "$1" =~ ${EDGE}) ]]; then
  echo "usage: bash ${BASH_SOURCE[0]} <version, e.g. 0.5.0, or edge build, e.g. edge-1a2b3c4> [<the copy's folder>]" >&2
  exit 2
fi
VERSION="$1"
FOLDER="$(cd "${2:-.}" && pwd)"
# The copy's compose file: VIKHA_COMPOSE_FILE (the updater names the folder's), else the one beside this script.
OWN_COMPOSE="${VIKHA_COMPOSE_FILE:-${DEPLOY}/compose.yaml}"
OWN_COMPOSE="$(cd "$(dirname "${OWN_COMPOSE}")" && pwd)/${OWN_COMPOSE##*/}"
# Compose over the copy, its folder the project directory. The folder's own files are not named: a `--file` would make
# Compose skip the team's compose.override.yaml (and the COMPOSE_FILE its .env may set).
COMPOSE=(docker compose --project-directory "${FOLDER}")
IS_BUNDLED=true
[[ "${OWN_COMPOSE}" == "${FOLDER}/compose.yaml" ]] || { IS_BUNDLED=false && COMPOSE+=(--file "${OWN_COMPOSE}"); }
# Where the app's /health answers: this machine's published port, or VIKHA_HEALTH_URL (the updater reaches the app
# on the copy's own network). The Host header names this machine, the only host the app answers besides its own.
HEALTH_URL="${VIKHA_HEALTH_URL:-}"
# The exit code after the copy went back to the previous version (the updater reads it as «rolled back»).
ROLLED_BACK=4
# The release's bundle (scripts/bundle.sh) and the files of it a copy's folder holds.
BUNDLE_URL="${VIKHA_BUNDLE_URL:-https://github.com/codestreamly/vikha/releases/download/vikha-v${VERSION}/vikha-deploy-${VERSION}.tar.gz}"
BUNDLE_FILES=(compose.yaml upgrade.sh install-vikha.sh install-checks.sh install-from.sh install.sh backups.sh .env.example INSTALL.md)
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/vikha-upgrade.XXXXXX")"
trap 'rm -rf "${STAGE}"' EXIT
# The name an edited compose.yaml is kept under (empty: it was not edited), and why it is kept (`check_edited`).
KEPT="" WHY_KEPT="was edited in this copy"

compose() { (cd "${FOLDER}" && "${COMPOSE[@]}" "$@"); }

# One line the updater reads as the step the upgrade is at: download, backup or restart.
step() { echo "upgrade: step $1"; }

# What a build's image says it was built from, `<product version>+<commit>`, read from the image this machine holds.
version_label() {
  docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "${IMAGE}:$1"
}

# What /health answers for a tag: a release its `version`, an edge build its commit as `build`, a build made on this
# machine the commit its image's label names.
answers_as() {
  local label
  if [[ "$1" =~ ${EDGE} ]]; then printf '"build":"%s"' "${BASH_REMATCH[1]}" && return; fi
  if [[ "$1" =~ ${RELEASE} ]]; then printf '"version":"%s"' "$1" && return; fi
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; an empty answer matches no build
  label="$(version_label "$1")"
  printf '"build":"%s"' "${label#*+}"
}

# Whether /health answers `ok` as the given tag within WAIT_SECONDS.
healthy() {
  local answer _ expected
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  expected="$(answers_as "$1")"
  for _ in $(seq "${WAIT_SECONDS}"); do
    answer="$(curl --silent --fail --max-time 2 --header 'Host: 127.0.0.1' "${HEALTH_URL}" || true)"
    if [[ "${answer}" == *'"status":"ok"'* && "${answer}" == *"${expected}"* ]]; then return 0; fi
    sleep 1
  done
  echo "upgrade: /health did not answer ok with version $1 in ${WAIT_SECONDS}s; it last said: ${answer:-nothing}" >&2
  return 1
}

# The release's upgrade manifest: the bundle's, or a checkout's upgrade files joined as scripts/bundle.sh joins them.
manifest() {
  local file separator=''
  if [[ "${IS_BUNDLED}" == true ]]; then cat "${STAGE}/new/upgrade-manifest.json"; return; fi
  printf '{"releases":['
  for file in "${DEPLOY}"/upgrades/*.json; do printf '%s' "${separator}" && cat "${file}" && separator=','; done
  printf ']}'
}

# Whether the first release's version is newer than the second's, number by number.
is_newer() {
  local ordered
  ordered="$(printf '%s\n' "$1" "$2" | sort -t . -k 1,1n -k 2,2n -k 3,3n)"
  [[ "$1" != "$2" && "${ordered##*$'\n'}" == "$1" ]]
}

# The product version the copy runs, into BUILT_FROM: a release's is its tag, any other build's is in its image's label.
# Such a build is past the release it names, so a release not newer than it is older code than the copy's data: refused.
read_built_from() {
  local label
  BUILT_FROM="${PREVIOUS}"
  if [[ "${PREVIOUS}" =~ ${RELEASE} ]]; then return; fi
  # shellcheck disable=SC2310,SC2311 # an image that cannot be read is refused on the next line
  label="$(version_label "${PREVIOUS}" || true)"
  BUILT_FROM="${label%%+*}"
  [[ "${BUILT_FROM}" =~ ${RELEASE} ]] ||
    { echo "upgrade: the image ${IMAGE}:${PREVIOUS} does not say which version it was built from; nothing was changed" >&2 && return 1; }
  # shellcheck disable=SC2310 # the answer is a condition
  [[ "${VERSION}" =~ ${EDGE} ]] || is_newer "${VERSION}" "${BUILT_FROM}" ||
    { echo "upgrade: ${VERSION} is not newer than ${BUILT_FROM}, which the running ${PREVIOUS} was built from; nothing was changed" >&2 && return 1; }
}

# The plan from the previous version to this one, from the new image (interface/upgradePlan.ts): NUL-ended fields.
# An edge build is planned to `edge`: every upgrade file newer than the copy's product version.
plan() {
  local fields to="${VERSION}"
  manifest > "${STAGE}/manifest.json"
  [[ "${VERSION}" =~ ${EDGE} ]] && to=edge
  docker run --rm -i --network none "${IMAGE}:${VERSION}" node src/main.ts upgrade-plan "${BUILT_FROM}" "${to}" \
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

# The updater recreated on the version .env now names, from a one-off container of the new updater's image.
recreate_updater() {
  # shellcheck disable=SC2016 # the container's shell expands them: the folder, then the compose command
  compose run --detach --rm --no-deps --entrypoint sh updater -c \
    'sleep 5; cd "$0" && "$@" up -d --no-deps updater' "${FOLDER}" "${COMPOSE[@]}" > /dev/null
  echo "upgrade: the updater moves to ${VERSION}-updater in a few seconds"
}

# VIKHA_VERSION in the copy's .env set to the new version, every other line kept.
record_version() {
  LC_ALL=C sed -E "s/${ENV_KEY}VIKHA_VERSION${ENV_IS}.*/VIKHA_VERSION=${VERSION}/" "${FOLDER}/.env" > "${FOLDER}/.env.upgrade"
  mv "${FOLDER}/.env.upgrade" "${FOLDER}/.env"
}

# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
PREVIOUS="$(env_value VIKHA_VERSION "${FOLDER}/.env")"
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
PORT="$(env_value VIKHA_PORT "${FOLDER}/.env")"
PORT="${PORT:-63300}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:${PORT}/health}"
if [[ -z "${PREVIOUS}" ]]; then
  echo "upgrade: ${FOLDER}/.env names no VIKHA_VERSION: is this a copy's folder? (deploy/README.md)" >&2
  exit 1
fi
if [[ "${PREVIOUS}" == "${VERSION}" ]]; then
  echo "upgrade: the copy already runs ${VERSION}"
  exit 0
fi
read_built_from
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
PROFILES="$(env_value COMPOSE_PROFILES "${FOLDER}/.env")"
SERVICES=(gantt)
[[ ",${PROFILES}," == *,updater,* ]] && SERVICES+=(updater)

if [[ "${VERSION}" =~ ${EDGE} ]]; then
  echo "upgrade: ${PREVIOUS} -> ${VERSION}; its commit: ${COMMITS}${BASH_REMATCH[1]}"
else
  echo "upgrade: ${PREVIOUS} -> ${VERSION}; the release's notes: ${RELEASES}${VERSION}"
fi
step download
VIKHA_VERSION="${VERSION}" compose pull "${SERVICES[@]}"
if [[ "${IS_BUNDLED}" == true ]]; then
  fetch_bundle
  check_edited
fi
plan
# Named before anything can lead to the way back, which starts the checkout's own compose file again.
[[ "${IS_BUNDLED}" == true ]] || bash "${DEPLOY}/install.sh" --keep-address "${FOLDER}"
step backup
compose up -d --wait db backup
compose stop gantt
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
dump="$(take_dump "${FOLDER}" "${VERSION}")"
echo "upgrade: dumped the app's schema to ${dump}"
step restart
# shellcheck disable=SC2310 # a failure here is the branch taken: it leads to the way back
if run_plan step && { [[ "${IS_BUNDLED}" != true ]] || take_bundle; } &&
  VIKHA_VERSION="${VERSION}" compose up -d gantt && healthy "${VERSION}" && run_plan check; then
  record_version
  if [[ "${SERVICES[*]}" == *updater* ]]; then recreate_updater; fi
  # The copy's own address, read after install.sh may have named it; the default is compose.yaml's.
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  DOMAIN="$(env_value VIKHA_DOMAIN "${FOLDER}/.env")"
  echo "upgrade: the copy runs ${VERSION}; open https://${DOMAIN:-vikha.local}"
  exit 0
fi
if [[ "${IS_BUNDLED}" == true ]]; then
  put_files "${STAGE}/old" "${FOLDER}" "${BUNDLE_FILES[@]}"
  [[ -z "${KEPT}" ]] || rm -f "${FOLDER}/${KEPT}"
fi
roll_back "${dump}" "${PREVIOUS}"
echo "upgrade: ${VERSION} did not start; the copy runs ${PREVIOUS} again, on the data of ${dump##*/}" >&2
exit "${ROLLED_BACK}"
