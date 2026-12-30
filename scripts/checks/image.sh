#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The production image starts and answers (stage `image`): build apps/gantt/Dockerfile for the checkout's commit, run
# it as it ships, on a free port of 127.0.0.1, against a throwaway PostgreSQL and the invented team of the tests, then
# wait for GET /health to answer 200 with the version in version.txt and the commit it was built from, and for POST
# /api/backup to give all of the data as a file that brings it all back: only here does the image's own pg_dump run.
# The image's version label must read <version>+<short commit> (a Docker tag cannot hold «+», so the label carries it).
# Everything it starts (the containers, their network, the team folder) is removed at the end, green or red; the
# image is tagged vikha:image-check, never the running app's vikha:local.
#
# The app's tests run on the checkout; only this stage runs the code as the image holds it, with its own command (no
# compose mounts, no watch mode). A module the server imports that the image lacks fails it: the server dies at start
# and /health never answers (the crash of 9 Dec 2026). On a failure the server's log is printed.
#
#   bash scripts/checks/image.sh                     the commit is HEAD's
#   VIKHA_BUILD=abc1234 bash scripts/checks/image.sh  a commit given
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT}"
# shellcheck source=scripts/backups.sh
source "${ROOT}/scripts/backups.sh"

IMAGE="vikha:image-check"
NAME="vikha-image-check-$$"
TEAM="$(mktemp -d "${TMPDIR:-/tmp}/vikha-image.XXXXXX")"
WAIT_SECONDS=90

# shellcheck disable=SC2329 # invoked by the EXIT trap below
cleanup() {
  docker rm --force --volumes "${NAME}" "${NAME}-db" >/dev/null 2>&1 || true
  docker network rm "${NAME}" >/dev/null 2>&1 || true
  rm -rf "${TEAM}"
}
trap cleanup EXIT

# All of the copy's data, as the page asks for it, and the way back: the server stopped and its schema emptied, the file
# is loaded as scripts/restore.sh loads a dump, and every table must hold as many rows as it did.
saves_its_data() {
  local kept loaded
  curl --silent --show-error --fail --max-time 60 --request POST --output "${TEAM}/data.dump" \
    "http://127.0.0.1:${port}/api/backup"
  docker stop "${NAME}" >/dev/null
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  kept="$(row_counts "${NAME}-db" postgres)"
  if ! grep --quiet '^workspaces 1$' <<< "${kept}"; then
    echo "image: the server kept no workspace of the invented team, so its file proves nothing" >&2
    exit 1
  fi
  docker exec "${NAME}-db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -c \
    "SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
  restore_into "${NAME}-db" "${TEAM}/data.dump" postgres
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  loaded="$(row_counts "${NAME}-db" postgres)"
  if [[ "${loaded}" != "${kept}" ]]; then
    echo "image: the file of all the data brought back other rows than the copy held:" >&2
    diff <(echo "${kept}") <(echo "${loaded}") >&2 || true
    exit 1
  fi
  echo "image: POST /api/backup gave all of the data as a file that brings back every row of every table"
}

expected="$(tr -d '[:space:]' < version.txt)"
build="${VIKHA_BUILD:-$(git rev-parse --short HEAD)}"
port="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
password="$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
cp apps/gantt/server/test/fixtures/config.toml "${TEAM}/config.toml"
chmod 755 "${TEAM}"
chmod 644 "${TEAM}/config.toml"

echo "image: building apps/gantt/Dockerfile as ${IMAGE} (${expected}+${build})"
docker build --quiet --file apps/gantt/Dockerfile --tag "${IMAGE}" \
  --build-arg VIKHA_BUILD="${build}" --build-arg VIKHA_VERSION="${expected}" . >/dev/null
label="$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "${IMAGE}")"
if [[ "${label}" != "${expected}+${build}" ]]; then
  echo "image: the version label is ${label}, not ${expected}+${build}" >&2
  exit 1
fi

docker network create "${NAME}" >/dev/null
docker run --detach --name "${NAME}-db" --network "${NAME}" \
  --env POSTGRES_PASSWORD="${password}" postgres:17 >/dev/null
for _ in $(seq "${WAIT_SECONDS}"); do
  if docker exec "${NAME}-db" pg_isready --quiet --username postgres --host 127.0.0.1; then break; fi
  sleep 1
done

docker run --detach --name "${NAME}" --network "${NAME}" --publish "127.0.0.1:${port}:8080" \
  --env DATABASE_URL="postgresql://postgres:${password}@${NAME}-db:5432/postgres" \
  --env TEAM_FILE=/team/config.toml \
  --volume "${TEAM}:/team:ro" \
  "${IMAGE}" >/dev/null

echo "image: waiting for http://127.0.0.1:${port}/health (version ${expected}, build ${build})"
for _ in $(seq "${WAIT_SECONDS}"); do
  running="$(docker inspect --format '{{.State.Running}}' "${NAME}")"
  if [[ "${running}" != "true" ]]; then
    echo "image: the server stopped before it answered" >&2
    break
  fi
  health="$(curl --silent --fail --max-time 2 "http://127.0.0.1:${port}/health" || true)"
  answered="$(printf '%s' "${health}" | python3 -c 'import json, sys; h = json.load(sys.stdin); print(h.get("version", "") + "+" + h.get("build", ""))' 2>/dev/null || true)"
  if [[ -n "${answered}" ]]; then
    if [[ "${answered}" == "${expected}+${build}" ]]; then
      echo "image: /health answered 200 with version ${expected} and build ${build}"
      saves_its_data
      exit 0
    fi
    echo "image: /health answered ${answered}, the checkout is ${expected}+${build}" >&2
    break
  fi
  sleep 1
done

echo "image: no healthy answer; the server's log:" >&2
docker logs "${NAME}" 2>&1 | tail -40 >&2
exit 1
