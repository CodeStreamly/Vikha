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
# shellcheck source=scripts/checks/image_run.sh
source "${ROOT}/scripts/checks/image_run.sh" image

IMAGE="vikha:image-check"
NAME="vikha-image-check-$$"
TEAM="$(mktemp -d "${TMPDIR:-/tmp}/vikha-image.XXXXXX")"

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

prepare_run
cp apps/gantt/server/test/fixtures/config.toml "${TEAM}/config.toml"
chmod 755 "${TEAM}"
chmod 644 "${TEAM}/config.toml"

build_image "${IMAGE}" "${expected}" "${build}"
docker network create "${NAME}" >/dev/null
start_database "${NAME}-db" "${NAME}" "${password}"
docker run --detach --name "${NAME}" --network "${NAME}" --publish "127.0.0.1:${port}:8080" \
  --env DATABASE_URL="postgresql://postgres:${password}@${NAME}-db:5432/postgres" \
  --env TEAM_FILE=/team/config.toml \
  --volume "${TEAM}:/team:ro" \
  "${IMAGE}" >/dev/null
wait_for_health "${NAME}" "${port}" "${expected}" "${build}"
saves_its_data
