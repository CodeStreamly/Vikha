#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Development on the demo studio (VK-40, #256), in one command: starts the local Supabase, gives the app its role,
# starts apps/gantt/compose.yaml on an empty database, and leaves the demo to the first person who signs in, who gets
# it as every newcomer to a copy does: the invented studio put in through the use cases, that person its owner.
#
# A database that already holds the app's tables is emptied first, and never silently: the script shows the rows of
# each table, waits for the word `replace` on its input, and keeps a dump in .workspace/backups before it deletes
# (apps/gantt/README.md says how a dump goes back). Anything else typed, or no input at all, deletes nothing. What goes
# is what the app's role `vikha` owns, and the task copies in the app's volume; the accounts people signed in with
# (Supabase Auth) and the key that seals tokens stay.
#
# It empties one database only, the local development one: the container supabase_db_vikha-dev of a Docker on this
# machine, and only where apps/gantt/.env is development's (VIKHA_TEAM=./.workspace/team, as .env.example has it). A
# checkout pointed at a team's own folders, and a Docker elsewhere, are refused before anything starts.
#
#   cp apps/gantt/.env.example apps/gantt/.env && bash scripts/seed.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/backups.sh
source "${ROOT}/scripts/backups.sh"
GANTT="${ROOT}/apps/gantt"
CONTAINER="supabase_db_vikha-dev"
DEVELOPMENT_TEAM="./.workspace/team"
WAIT_SECONDS=120
# The shell's own values would win over .env in compose.yaml.
unset VIKHA_SECRETS VIKHA_TEAM VIKHA_FINANCE VIKHA_BACKUPS

# Development's compose project, by its name and file, whatever COMPOSE_* the shell sets.
compose() {
  docker compose --project-name vikha-dev --file compose.yaml "$@"
}

# Fails, saying why, unless apps/gantt/.env is development's.
check_development() {
  local team
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  team="$(env_value VIKHA_TEAM "${GANTT}/.env")"
  if [[ "${team}" == "${DEVELOPMENT_TEAM}" ]]; then return 0; fi
  if [[ "${team}" == "./seed/team" ]]; then
    echo "seed: apps/gantt/.env is the retired seed's: set VIKHA_TEAM=./.workspace/team and" \
      "VIKHA_FINANCE=./.workspace/finance in it, then run this again; nothing was changed" >&2
    return 1
  fi
  printf 'seed: apps/gantt/.env has VIKHA_TEAM=%s, not %s: this checkout runs another workspace; nothing was changed\n' \
    "${team:-<none>}" "${DEVELOPMENT_TEAM}" >&2
  printf 'seed: for development: cp apps/gantt/.env.example apps/gantt/.env\n' >&2
  return 1
}

# Fails, saying where it is, when the Docker the shell is set to is not on this machine.
check_docker() {
  local where
  where="$(docker context inspect --format '{{.Endpoints.docker.Host}}')"
  if [[ "${where}" == unix://* || "${where}" == npipe://* ]]; then return 0; fi
  echo "seed: Docker at '${where}' is not on this machine (DOCKER_HOST, docker context); nothing was changed" >&2
  return 1
}

# The database's password, made once, and the folders git ignores.
prepare() {
  mkdir -p "${GANTT}/.workspace/secrets" "${GANTT}/.workspace/backups" "${GANTT}/.workspace/team" \
    "${GANTT}/.workspace/finance" "${GANTT}/.secrets"
  if [[ ! -s "${GANTT}/.secrets/db_password" ]]; then
    openssl rand -base64 32 | tr -d '\n' > "${GANTT}/.secrets/db_password"
    echo "seed: made apps/gantt/.secrets/db_password"
  fi
}

# Shows what the database holds and fails unless the person types `replace`.
confirm() {
  local answer=""
  echo "seed: the development database already holds data; rows per table:"
  printf '%s\n' "$1" | sed 's/^/  /'
  echo "seed: it will be deleted, after a dump, and the demo starts over. Type replace to go on:"
  read -r answer || true
  if [[ "${answer}" != "replace" ]]; then
    echo "seed: nothing was deleted; to start the app as it is: cd apps/gantt && docker compose up -d --build" >&2
    return 1
  fi
}

# Dumps the app's schema as the app's role, as the backup service does; fails, leaving no file, when it cannot.
keep_dump() {
  local file
  file="${GANTT}/.workspace/backups/gantt-$(date +%Y-%m-%d-%H%M%S)-before-seed.dump"
  if ! docker exec "${CONTAINER}" pg_dump --username=supabase_admin --role=vikha --format=custom --schema=public \
    postgres > "${file}.part"; then
    rm -f "${file}.part"
    echo "seed: the dump failed, so nothing was deleted; the app is stopped (docker compose up -d starts it)" >&2
    return 1
  fi
  mv "${file}.part" "${file}"
  echo "seed: what the database held is kept in ${file}"
}

# Waits until the app answers /health on its port; fails after WAIT_SECONDS.
wait_for_app() {
  local _
  for _ in $(seq "${WAIT_SECONDS}"); do
    if curl --silent --fail --max-time 2 http://127.0.0.1:63200/health >/dev/null; then return 0; fi
    sleep 1
  done
  echo "seed: the app did not answer /health in ${WAIT_SECONDS}s: docker compose logs gantt" >&2
  return 1
}

# Fails when the app made a workspace of its settings at the start: the first sign-in would then get no demo.
check_empty() {
  local held
  held="$(docker exec "${CONTAINER}" psql -X -q -At -U supabase_admin -d postgres \
    -c 'SELECT count(*) FROM public.workspaces')"
  if [[ "${held}" == "0" ]]; then return 0; fi
  echo "seed: the app made a workspace of its settings, so nobody gets the demo: take the tracker's and the" \
    "calendar's values out of apps/gantt/.env and apps/gantt/.workspace/secrets/confluence.env, move" \
    "apps/gantt/.workspace/team/config.toml away if it is there, then run this again" >&2
  return 1
}

check_development
check_docker
prepare
supabase start --workdir "${GANTT}"
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
tables="$(row_counts "${CONTAINER}" supabase_admin)"
if [[ -n "${tables}" ]]; then confirm "${tables}"; fi
cd "${GANTT}"
build="$(git rev-parse --short HEAD)"
export VIKHA_BUILD="${build}"
compose stop gantt backup
if [[ -n "${tables}" ]]; then
  keep_dump
  docker exec "${CONTAINER}" psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -c 'DROP OWNED BY vikha'
fi
compose run --rm --no-deps -T gantt rm -rf /data/jira < /dev/null
VIKHA_SUPABASE_DB="${CONTAINER}" bash "${GANTT}/supabase/app-role.sh"
compose up -d --build
wait_for_app
check_empty
echo "seed: open https://vikha-dev.local: the first person to sign in gets the demo studio and owns it"
