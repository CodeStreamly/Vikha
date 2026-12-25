#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The owner's whole restore after Docker was cleaned (VK-39): starts the local Supabase on its (now empty) volume,
# gives the app its role, loads the newest dump from VIKHA_BACKUPS, or the one named, into the app's schema, starts the
# app, and prints which dump it loaded, of which day, and the rows of every table.
#
# It loads only into an empty schema: when `public` already holds a table, it stops and changes nothing, so it can
# never overwrite the data it was meant to save. The dump folder comes from the workspace (scripts/backups.sh).
# The dump goes in as the app's role `vikha` (pg_restore --role; no owners, no grants), in one transaction: all or
# nothing.
#
#   bash scripts/restore.sh [<a dump file>, the newest by default]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/backups.sh
source "${ROOT}/scripts/backups.sh"
CONTAINER="${VIKHA_SUPABASE_DB:-supabase_db_vikha-dev}"

# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
folder="$(backups_folder "${ROOT}")"
if [[ -z "${folder}" ]]; then
  echo "restore: VIKHA_BACKUPS is not set in apps/gantt/.env; it names the folder the dumps are in" >&2
  exit 1
fi
check_folder "${folder}"
dump="${1:-}" which="the dump"
if [[ -z "${dump}" ]]; then
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  dump="$(newest_dump "${folder}")"
  which="the newest dump"
fi
[[ -f "${dump}" ]] || { echo "restore: there is no dump at ${dump}" >&2 && exit 1; }
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
day="$(dump_day "${dump}")"
echo "restore: ${which} is ${dump##*/}, of ${day}"

supabase start --workdir "${ROOT}/apps/gantt"
bash "${ROOT}/apps/gantt/supabase/app-role.sh"

# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
tables="$(row_counts "${CONTAINER}" supabase_admin)"
if [[ -n "${tables}" ]]; then
  echo "restore: the database already holds the app's tables; nothing was loaded. They are:" >&2
  printf '  %s\n' "${tables}" >&2
  echo "restore: it loads only into an empty database, after the volume was removed" >&2
  exit 1
fi

restore_into "${CONTAINER}" "${dump}" supabase_admin --role=vikha
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
counts="$(row_counts "${CONTAINER}" supabase_admin)"
echo "restore: loaded ${dump##*/} (of ${day}); rows per table:"
printf '%s\n' "${counts}" | sed 's/^/  /'

cd "${ROOT}/apps/gantt"
docker compose up -d --build
echo "restore: the app is starting at https://vikha-dev.local"
