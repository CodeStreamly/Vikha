#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# How light a copy of this tree is (#261): builds the app's and the updater's image, installs a new copy from the
# bundle as a team does (deploy/INSTALL.md: unpack, install.sh, docker compose up), then measures it at rest with its
# demo workspace open (footprint_measure.py says how). Prints the numbers as one line of JSON on stdout, everything
# else on stderr. .github/workflows/footprint.yml runs it on the release's pull request. Eight minutes after the build.
#
# The images are tagged 900.0.3, a version no release has, so no tag of a real release on this machine is touched
# and nothing is pulled from the registry for them. Everything it makes is removed at the end, green or red.
#
#   bash scripts/checks/footprint.sh > numbers.json      needs Docker with compose, curl, openssl and python3
#   FOOTPRINT_MACHINE="a small server" ...               what the README calls the machine
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VERSION="900.0.3"
IMAGE="ghcr.io/codestreamly/vikha:${VERSION}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/vikha-footprint.XXXXXX")"
WORK="$(cd "${WORK}" && pwd -P)"
COPY="${WORK}/copy"
WAIT_SECONDS=120
port="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
url="http://127.0.0.1:${port}"

# shellcheck disable=SC2329 # invoked by the EXIT trap below
cleanup() {
  local code=$?
  if [[ -f "${COPY}/.env" ]]; then
    if [[ "${code}" -ne 0 ]]; then
      echo "footprint: the copy's log:" >&2
      (cd "${COPY}" && docker compose logs --no-color --tail 60) >&2 || true
    fi
    (cd "${COPY}" && docker compose down --volumes --remove-orphans --timeout 5) > /dev/null 2>&1 ||
      echo "footprint: the copy was not taken down whole" >&2
  fi
  docker image rm --force "${IMAGE}" "${IMAGE}-updater" > /dev/null 2>&1 || true
  rm -rf "${WORK}"
}
trap cleanup EXIT

cd "${ROOT}"
echo "footprint: building the app and its updater from this tree" >&2
docker build --quiet --file apps/gantt/Dockerfile --tag "${IMAGE}" . >&2
docker build --quiet --file apps/gantt/Dockerfile --target updater --tag "${IMAGE}-updater" . >&2
bash scripts/bundle.sh "${VERSION}" "${WORK}/bundle" >&2

mkdir -p "${COPY}"
tar -xzf "${WORK}/bundle/vikha-deploy-${VERSION}.tar.gz" -C "${COPY}"
cd "${COPY}"
bash install.sh >&2
# A project and a port of its own, as INSTALL.md's step 5 names them. No update may start while it is measured.
grep -v -E '^(VIKHA_PORT|VIKHA_DOMAIN)=' .env > .env.named
printf '%s\n' "COMPOSE_PROJECT_NAME=vikha-footprint-$$" "VIKHA_PORT=${port}" VIKHA_DOMAIN=footprint.local \
  VIKHA_AUTO_UPDATE=off >> .env.named
mv .env.named .env
docker compose up -d >&2

for _ in $(seq "${WAIT_SECONDS}"); do
  health="$(curl --silent --fail --max-time 2 "${url}/health" || true)"
  if [[ "${health}" == *'"status":"ok"'* ]]; then
    echo "footprint: the copy answers; measuring it at rest" >&2
    python3 "${ROOT}/scripts/checks/footprint_measure.py" "${url}" "${IMAGE}"
    exit 0
  fi
  sleep 1
done
echo "footprint: /health did not answer ok; it last said: ${health:-nothing}" >&2
exit 1
