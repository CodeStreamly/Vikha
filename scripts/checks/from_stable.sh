#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# A copy of the last Stable goes to this version and loses nothing (stage `from-stable`, run by its name only; on GitHub
# the job beside the release's measure, .github/workflows/footprint.yml). The image of the newest release tag is started
# on a new throwaway PostgreSQL and filled with invented records through its own answers, then stopped, and the image
# built from this checkout is started on the same database and the same /data: whatever the last Stable answered must be
# answered the same. Three times: an empty database, one record of each kind, and the full demo studio.
#
# It fails when the new image does not start, with the migration that did not run, and when a record is gone or changed,
# with its name. What is put in and read, and what may differ, is scripts/checks/from_stable.json; who decides is
# scripts/checks/from_stable.py. The app enters as the role deploy/compose.yaml gives it, and the sql steps of the
# breaking releases since the last Stable run between the two versions, as deploy/upgrade.sh runs them; a shell step
# needs a copy's folder and is only named.
#
# Nothing of its own stays, green or red: the containers, the volume of /data, the network, the folder, the image built
# here, and every image it had to download.
#
#   bash scripts/checks/from_stable.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT}"
# shellcheck source=scripts/backups.sh
source "${ROOT}/scripts/backups.sh"
# shellcheck source=scripts/checks/image_run.sh
source "${ROOT}/scripts/checks/image_run.sh" from-stable

PUBLISHED="ghcr.io/codestreamly/vikha"
NAME="vikha-from-stable-$$"
NEW="vikha:from-stable-$$"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/vikha-from-stable.XXXXXX")"
downloaded=()

remove_copy() {
  docker rm --force --volumes "${NAME}" "${NAME}-db" >/dev/null 2>&1 || true
  docker volume rm "${NAME}-data" >/dev/null 2>&1 || true
}

# shellcheck disable=SC2329 # invoked by the EXIT trap below
cleanup() {
  remove_copy
  docker network rm "${NAME}" >/dev/null 2>&1 || true
  docker image rm "${NEW}" ${downloaded[@]+"${downloaded[@]}"} >/dev/null 2>&1 || true
  rm -rf "${WORK}"
}
trap cleanup EXIT

decide() {
  python3 "${ROOT}/scripts/checks/from_stable.py" "$@"
}

# The image there, downloaded when this machine has none of it.
have_image() {
  if docker image inspect "$1" >/dev/null 2>&1; then return; fi
  echo "${CHECK}: downloading $1"
  downloaded+=("$1")
  docker pull --quiet "$1" >/dev/null
}

# The role the app enters the database as, made by the statements a copy's database runs at its first start.
make_role() {
  docker exec --interactive "${NAME}-db" sh -c 'mkdir -p /run/secrets && cat > /run/secrets/db_password' <<< "${password}"
  sed -n '/^  app-role:$/,$ s/^      //p' deploy/compose.yaml |
    docker exec --interactive "${NAME}-db" psql -X -q -U postgres -d postgres >/dev/null
}

# This image serving the database and /data. Sign-in is set up at a server that never answers, so the copy keeps its
# people and their roles, and whoever opens it on its own machine still enters by name.
serve() {
  docker run --detach --name "${NAME}" --network "${NAME}" --publish "127.0.0.1:${port}:8080" \
    --env DATABASE_URL="postgresql://vikha:${password}@${NAME}-db:5432/postgres" \
    --env VIKHA_SIGN_IN_URL=http://signin.invalid/auth/v1 --env VIKHA_SIGN_IN_KEY=public-key \
    --env VIKHA_SIGN_IN_WAYS=google --env CACHE_DIR=/data --volume "${NAME}-data:/data" "$1" >/dev/null
}

# One statement of a step as the database's superuser, a check (`on`) in a transaction that may only read; `answer` is
# what it answers, bare. Fails with the step's name when the database cannot run it.
ask_database() {
  local step="$1" reads="$2" statement="$3"
  if ! answer="$(docker exec --env PGOPTIONS="-c default_transaction_read_only=${reads}" "${NAME}-db" \
    psql -X -q -At -v ON_ERROR_STOP=1 -U postgres -d postgres -c "${statement}")"; then
    echo "${CHECK}: the database could not run the step ${step}" >&2
    return 1
  fi
}

# The sql steps of the breaking releases since the last Stable, each where it applies, then its own check.
take_steps() {
  local step applies action verify answer
  decide steps "${last}" "${WORK}/upgrade-manifest.json" > "${WORK}/steps"
  while IFS= read -r -u 3 -d '' step; do
    IFS= read -r -u 3 -d '' applies && IFS= read -r -u 3 -d '' action && IFS= read -r -u 3 -d '' verify
    ask_database "${step}" on "${applies}"
    if [[ "${answer}" != t ]]; then continue; fi
    echo "${CHECK}: the step ${step}"
    ask_database "${step}" off "${action}"
    ask_database "${step}" on "${verify}"
    if [[ "${answer}" != t ]]; then
      echo "${CHECK}: the step ${step} did not do what it says" >&2
      return 1
    fi
  done 3< "${WORK}/steps"
}

# The new version up on the data of the last Stable; when it does not come up, the migration that did not run.
start_new() {
  local unrun
  serve "${NEW}"
  # shellcheck disable=SC2310 # the function returns its failure itself, and it is answered here
  if wait_for_health "${NAME}" "${port}" "${expected}" "${build}"; then return; fi
  unrun="$(docker logs "${NAME}" 2>&1 | grep -oE 'The migration [0-9A-Za-z_]+ did not run' | head -n 1 || true)"
  echo "${CHECK}: $1: ${expected} did not start on the data of ${last}. ${unrun:-No migration failed: see the log above}" >&2
  return 1
}

# This database filled under the last Stable and read under it and under the new version.
go_from_stable() {
  local database="$1" url="http://127.0.0.1:${port}"
  echo "${CHECK}: ${database}: from ${last} to ${expected}+${build}"
  start_database "${NAME}-db" "${NAME}" "${password}"
  make_role
  serve "${PUBLISHED}:${last}"
  wait_for_health "${NAME}" "${port}" "${last}"
  decide fill "${url}" "${database}" "${last}" > "${WORK}/kept.json"
  if [[ "${database}" == one ]]; then
    row_counts "${NAME}-db" postgres > "${WORK}/rows"
    decide tables "${WORK}/rows"
  fi
  decide read "${url}" "${WORK}/kept.json" > "${WORK}/was.json"
  docker stop "${NAME}" >/dev/null
  docker rm "${NAME}" >/dev/null
  take_steps
  start_new "${database}"
  decide read "${url}" "${WORK}/kept.json" > "${WORK}/now.json"
  decide compare "${WORK}/was.json" "${WORK}/now.json" "${last}" "${WORK}/upgrade-manifest.json"
  echo "${CHECK}: ${database}: every record of ${last} is answered the same"
  remove_copy
}

prepare_run
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the command returns its failure itself
last="$(git tag --list 'vikha-v*' | decide last)"
bash scripts/bundle.sh "${expected}" "${WORK}" >/dev/null

have_image "${PUBLISHED}:${last}"
have_image postgres:17
build_image "${NEW}" "${expected}" "${build}"
docker network create "${NAME}" >/dev/null
for database in empty one demo; do go_from_stable "${database}"; done
