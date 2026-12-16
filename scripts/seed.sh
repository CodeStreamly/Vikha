#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Development on the invented workspace (VK-40), in one command: starts the local Supabase, gives the app its role,
# starts apps/gantt/compose.yaml, then fills the chart from apps/gantt/seed/: its Jira cache into the app's cache
# volume, its payments file into the database. Acme, Lumen Works, Nadia, Omar and Pat are invented; no company's
# folder is read.
#
# It runs only where apps/gantt/.env is the seeded one (VIKHA_TEAM=./seed/team, as .env.example has it): a checkout
# pointed at a team's own folders is never seeded. Safe to run again: the cache files are written over, and payments
# already in the database are kept (import-payments adds only the missing ones).
#
#   cp apps/gantt/.env.example apps/gantt/.env && bash scripts/seed.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GANTT="${ROOT}/apps/gantt"
SEEDED_TEAM="./seed/team"
WAIT_SECONDS=120

# The value of one key in apps/gantt/.env, quotes taken off; empty when the key or the file is missing.
env_value() {
  local line value
  [[ -f "${GANTT}/.env" ]] || return 0
  line="$(grep -E "^[[:space:]]*$1=" "${GANTT}/.env" | tail -n 1 || true)"
  value="${line#*=}"
  value="${value%\"}" value="${value#\"}" value="${value%\'}" value="${value#\'}"
  printf '%s\n' "${value}"
}

# Fails, saying why, unless apps/gantt/.env is the seeded development's.
check_seeded() {
  local team
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  team="$(env_value VIKHA_TEAM)"
  if [[ "${team}" != "${SEEDED_TEAM}" ]]; then
    printf 'seed: apps/gantt/.env has VIKHA_TEAM=%s, not %s: this checkout runs another workspace; nothing seeded\n' \
      "${team:-<none>}" "${SEEDED_TEAM}" >&2
    printf 'seed: for development: cp apps/gantt/.env.example apps/gantt/.env\n' >&2
    return 1
  fi
}

# The database's password, made once, and the folders git ignores.
prepare() {
  mkdir -p "${GANTT}/.workspace/secrets" "${GANTT}/.workspace/backups" "${GANTT}/.secrets"
  if [[ ! -s "${GANTT}/.secrets/db_password" ]]; then
    openssl rand -base64 32 | tr -d '\n' > "${GANTT}/.secrets/db_password"
    echo "seed: made apps/gantt/.secrets/db_password"
  fi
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

# The seed's Jira cache into the app's cache volume, written by the app's own user (tar over stdin; with
# COPYFILE_DISABLE and --no-xattrs, macOS tar adds no ._ files and no attributes the container's tar warns about).
load_cache() {
  COPYFILE_DISABLE=1 tar --no-xattrs -C "${GANTT}/seed/jira" -cf - . |
    docker compose exec -T gantt sh -c 'mkdir -p /data/jira && tar -xf - -C /data/jira'
  echo "seed: the Jira cache holds the seed's items"
}

check_seeded
prepare
supabase start --workdir "${GANTT}"
bash "${GANTT}/supabase/app-role.sh"
cd "${GANTT}"
build="$(git rev-parse --short HEAD)"
VIKHA_BUILD="${build}" docker compose up -d --build
wait_for_app
load_cache
docker compose exec -T gantt node src/main.ts import-payments
docker compose restart gantt
wait_for_app
echo "seed: the invented workspace is at https://vikha.local"
