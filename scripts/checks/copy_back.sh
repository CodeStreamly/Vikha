#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# A copy brought back from an old copy's folder opens as it was, proven with real containers and a real dump (#375):
# .github/workflows/copy-back.yml runs it. From the images and the bundle of this tree it
#   1. installs a first copy, puts invented data in through its own API (copy_state.py: two people, a payment, a
#      procurement, a second workspace with an invented tracker token) and stops it, which writes its last dump;
#   2. installs a second copy into an empty folder with `install.sh --from`, on the same version, and runs the very
#      commands install.sh prints;
#   3. does the same into a third folder from the bundle of a newer version, where the last printed command is
#      upgrade.sh;
# and after 2 and 3 checks that the workspaces, people and money read back as the same text (AC1), and that the copy
# holds the first one's key and opens with it the token kept in the restored database (AC2). No tracker is called.
#
# The two versions are this tree under numbers no release has (900.0.1 and 900.0.2), so no tag of a real release on
# this machine is touched and nothing is pulled from the registry for them. Everything it makes (containers, volumes,
# networks, those tags, the folders) is removed at the end, green or red; on a failure the copies' logs come first.
#
#   bash scripts/checks/copy_back.sh      needs Docker with compose, curl, openssl and python3; no secret
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
IMAGE="ghcr.io/codestreamly/vikha"
BUILT="vikha:copy-back"
RUNS="900.0.1"
NEWER="900.0.2"
TOKEN="invented-tracker-token-375"
NAME="vikha-copy-back-$$"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/vikha-copy-back.XXXXXX")"
WORK="$(cd "${WORK}" && pwd -P)"
WAIT_SECONDS=120
port="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
url="http://127.0.0.1:${port}"

say() { echo "copy-back: $*"; }

# shellcheck disable=SC2329 # invoked by the EXIT trap below
cleanup() {
  local code=$? folder
  for folder in "${WORK}"/first "${WORK}"/second "${WORK}"/third; do
    [[ -f "${folder}/.env" ]] || continue
    if [[ "${code}" -ne 0 ]]; then
      echo "copy-back: the log of ${folder##*/}:" >&2
      (cd "${folder}" && docker compose logs --no-color --tail 60) >&2 || true
    fi
    (cd "${folder}" && docker compose down --volumes --remove-orphans --timeout 5) > /dev/null 2>&1 ||
      echo "copy-back: ${folder} was not taken down whole" >&2
  done
  docker image rm --force "${BUILT}" "${BUILT}-updater" "${IMAGE}:${RUNS}" "${IMAGE}:${RUNS}-updater" \
    "${IMAGE}:${NEWER}" "${IMAGE}:${NEWER}-updater" > /dev/null 2>&1 || true
  rm -rf "${WORK}"
}
trap cleanup EXIT

# The app's and the updater's image of this tree under a version of its own: /health answers version.txt.
tag_as() {
  local version="$1" kind
  mkdir -p "${WORK}/${version}"
  printf '%s\n' "${version}" > "${WORK}/${version}/version.txt"
  chmod 644 "${WORK}/${version}/version.txt"
  for kind in "" "-updater"; do
    printf 'FROM %s\nCOPY version.txt /app/version.txt\n' "${BUILT}${kind}" |
      docker build --quiet --tag "${IMAGE}:${version}${kind}" --file - "${WORK}/${version}" > /dev/null
  done
}

# A version's bundle unpacked into a new folder, as INSTALL.md's step 3 does it from the release.
unpack() {
  mkdir -p "$1"
  tar -xzf "${WORK}/bundles/vikha-deploy-$2.tar.gz" -C "$1"
}

# The address the person chose, INSTALL.md's step 5: the copy's own project name, its port and its domain.
name_address() {
  local folder="$1"
  grep -v -E '^(COMPOSE_PROJECT_NAME|VIKHA_PORT|VIKHA_DOMAIN|VIKHA_AUTO_UPDATE)=' "${folder}/.env" > "${folder}/.env.named"
  printf '%s\n' "COMPOSE_PROJECT_NAME=${NAME}-${folder##*/}" "VIKHA_PORT=${port}" VIKHA_DOMAIN=copy-back.local \
    VIKHA_AUTO_UPDATE=off >> "${folder}/.env.named"
  mv "${folder}/.env.named" "${folder}/.env"
}

# Waits for the copy to answer /health with the version given.
wait_for() {
  local answer="" _
  for _ in $(seq "${WAIT_SECONDS}"); do
    answer="$(curl --silent --fail --max-time 2 "${url}/health" || true)"
    if [[ "${answer}" == *'"status":"ok"'* && "${answer}" == *"\"version\":\"$1\""* ]]; then return 0; fi
    sleep 1
  done
  echo "copy-back: /health did not answer ok with version $1; it last said: ${answer:-nothing}" >&2
  return 1
}

# Waits for the app's own user to read a file of the copy's folder as the person has it there now.
app_reads() {
  local folder="$1" file="$2" _
  for _ in $(seq 30); do
    # not there yet, or the text before the edit: read again a second later, and said below when it stays so
    (cd "${folder}" && docker compose exec -T gantt cat "/${file}") > "${WORK}/read" 2> "${WORK}/refused" || true
    if cmp -s "${folder}/${file}" "${WORK}/read"; then return 0; fi
    sleep 1
  done
  echo "copy-back: the app does not read ${file} as the folder has it; it last said:" >&2
  cat "${WORK}/refused" >&2
  return 1
}

# The first copy brought back into the folder from the bundle of a version: install.sh --from, then what it printed.
bring_back() {
  local folder="$1" version="$2" last="$3" command printed_last
  unpack "${folder}" "${version}"
  (cd "${folder}" && bash install.sh --from "${WORK}/first") > "${WORK}/printed"
  cat "${WORK}/printed"
  name_address "${folder}"
  grep -v '^install: ' "${WORK}/printed" > "${WORK}/commands"
  printed_last="$(tail -n 1 "${WORK}/commands")"
  if [[ "${printed_last}" != "${last}" ]]; then
    echo "copy-back: the last command printed is '${printed_last}', not '${last}'" >&2
    return 1
  fi
  while IFS= read -r command <&3; do
    say "${folder##*/}: ${command}"
    (cd "${folder}" && VIKHA_BUNDLE_URL="file://${WORK}/bundles/vikha-deploy-${version}.tar.gz" bash -c "${command}")
  done 3< "${WORK}/commands"
  wait_for "${version}"
}

# AC1: what the copy holds reads as the same text as the first one did. AC2: its key is the first one's, in its folder
# and in its volume, and the server's own code opens with it the token the restored database holds.
check_same() {
  local folder="$1" sealed
  python3 "${ROOT}/scripts/checks/copy_state.py" read "${url}" > "${WORK}/after.json"
  diff -u "${WORK}/before.json" "${WORK}/after.json"
  say "${folder##*/}: AC1 the workspaces, people and money are as they were"
  cmp "${WORK}/first/secrets/workspace.key" "${folder}/secrets/workspace.key"
  (cd "${folder}" && docker compose exec -T gantt cat /data/workspace.key) > "${WORK}/volume.key"
  cmp "${WORK}/first/secrets/workspace.key" "${WORK}/volume.key"
  sealed="$(cd "${folder}" && docker compose exec -T db psql -X -q -At -U postgres -d postgres \
    -c "SELECT secrets FROM workspaces WHERE name = 'Lumen Works'")"
  (cd "${folder}" && docker compose exec -T gantt node --input-type=module -e '
    import { sealerOf } from "/app/apps/gantt/server/src/environment.ts";
    const [, sealed, token] = process.argv;
    if (JSON.parse(sealerOf(process.env).open(sealed)).trackerToken !== token) throw new Error("another token");
  ' "${sealed}" "${TOKEN}")
  say "${folder##*/}: AC2 the kept token opens with the same key"
}

cd "${ROOT}"
say "building the app and its updater from this tree"
docker build --quiet --file apps/gantt/Dockerfile --tag "${BUILT}" . > /dev/null
docker build --quiet --file apps/gantt/Dockerfile --target updater --tag "${BUILT}-updater" . > /dev/null
for version in "${RUNS}" "${NEWER}"; do
  tag_as "${version}"
  bash scripts/bundle.sh "${version}" "${WORK}/bundles"
done

say "the first copy, on ${RUNS}"
first="${WORK}/first"
unpack "${first}" "${RUNS}"
(cd "${first}" && bash install.sh)
name_address "${first}"
install -m 600 apps/gantt/seed/team/config.toml "${first}/team/config.toml"
# The images are only on this machine: `compose pull`, which upgrade.sh runs, skips a service that is never pulled.
printf 'services:\n  gantt:\n    pull_policy: never\n  updater:\n    pull_policy: never\n' > "${first}/compose.override.yaml"
(cd "${first}" && docker compose up -d)
wait_for "${RUNS}"
app_reads "${first}" team/config.toml
# Edited and added while the copy runs, only the person's to read, as install.sh leaves the two folders.
printf '\n# edited after the start\n' >> "${first}/team/config.toml"
install -m 600 apps/gantt/seed/finance/payments.json "${first}/finance/payments.json"
app_reads "${first}" team/config.toml
app_reads "${first}" finance/payments.json
(cd "${first}" && docker compose exec -T gantt node src/main.ts import-payments)
python3 scripts/checks/copy_state.py fill "${url}" "${TOKEN}"
python3 scripts/checks/copy_state.py read "${url}" > "${WORK}/before.json"
(cd "${first}" && docker compose stop)
compgen -G "${first}/backups/gantt-*-stop.dump" > /dev/null ||
  { echo "copy-back: the stopped copy wrote no dump" >&2 && exit 1; }

say "the second copy, brought back on the same version"
bring_back "${WORK}/second" "${RUNS}" "docker compose up -d"
check_same "${WORK}/second"
(cd "${WORK}/second" && docker compose down --volumes --timeout 5)

say "the third copy, brought back by the bundle of a newer version"
bring_back "${WORK}/third" "${NEWER}" "bash upgrade.sh ${NEWER}"
check_same "${WORK}/third"
grep -q "^VIKHA_VERSION=${NEWER}\$" "${WORK}/third/.env"
# The updater is recreated a few seconds after upgrade.sh ends: waited for, so nothing is left behind it.
for _ in $(seq "${WAIT_SECONDS}"); do
  updater="$(cd "${WORK}/third" && docker compose ps updater --format '{{.Image}}')"
  if [[ "${updater}" == "${IMAGE}:${NEWER}-updater" ]]; then
    say "both copies opened as the first one was"
    exit 0
  fi
  sleep 1
done
echo "copy-back: the updater did not move to ${NEWER}" >&2
exit 1
