#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The newest dump really restores (stage `restore`, VK-39): it is loaded into a throwaway PostgreSQL 17 (the server's
# major version, apps/gantt/supabase/config.jsonc) the way scripts/restore.sh loads it, as the app's role `vikha`, in
# one transaction, and every table of `public` is counted. A dump that does not load, or loads no table, fails the
# stage; so does a load after which PUBLIC or the role `anon` may run a function of `public`.
#
# Only the one dump file is copied into the throwaway container; the dump folder is never mounted, and nothing of the
# workspace's own database is touched. The container is removed at the end, green or red.
#
# It skips, saying why, where there is nothing to check: no dump folder configured (VIKHA_BACKUPS set empty, or no
# apps/gantt/.env, as in a fresh clone), or no Docker to run the throwaway database. A folder that is configured
# but holds no dump fails: the backups are not being made; so does a newest dump more than two days old while Docker
# runs (scripts/backups.sh → check_fresh).
#
#   bash scripts/checks/restore_check.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/backups.sh
source "${ROOT}/scripts/backups.sh"
NAME="vikha-restore-check-$$"
WAIT_SECONDS=60

# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
folder="$(backups_folder "${ROOT}")"
if [[ -z "${folder}" ]]; then
  echo "restore: skipped (0 checked): no dump folder here (VIKHA_BACKUPS is empty or apps/gantt/.env is absent)"
  exit 0
fi
check_folder "${folder}"
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
dump="$(newest_dump "${folder}")"
if ! docker info >/dev/null 2>&1; then
  echo "restore: skipped (0 checked): Docker does not answer, so no throwaway database for ${dump##*/}"
  exit 0
fi
# With Docker up the backup service runs, so its newest dump is at most two days old (VIKHA_NOW: a test's clock).
now="${VIKHA_NOW:-}"
if [[ -z "${now}" ]]; then now="$(date '+%s')"; fi
check_fresh "${dump}" "${now}"

# shellcheck disable=SC2329 # invoked by the EXIT trap below
cleanup() {
  docker rm --force --volumes "${NAME}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

password="$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
docker run --detach --name "${NAME}" --network none --env POSTGRES_PASSWORD="${password}" postgres:17 >/dev/null
ready=0
for _ in $(seq "${WAIT_SECONDS}"); do
  if docker exec "${NAME}" pg_isready --quiet --username postgres --host 127.0.0.1; then ready=1 && break; fi
  sleep 1
done
if [[ ${ready} -eq 0 ]]; then
  echo "restore: the throwaway PostgreSQL did not answer in ${WAIT_SECONDS}s" >&2
  exit 1
fi

# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
day="$(dump_day "${dump}")"
echo "restore: loading ${dump##*/} (of ${day}) into a throwaway PostgreSQL 17"
docker exec "${NAME}" psql -X -q -U postgres -d postgres -c \
  "CREATE ROLE vikha NOLOGIN NOSUPERUSER NOINHERIT; GRANT USAGE, CREATE ON SCHEMA public TO vikha;
   CREATE ROLE anon NOLOGIN; GRANT USAGE ON SCHEMA public TO anon;" >/dev/null
restore_into "${NAME}" "${dump}" postgres --role=vikha
# The functions the dump brought, and one the app's role makes after the load (its default privileges).
open_functions="$(docker exec "${NAME}" psql -X -q -At -v ON_ERROR_STOP=1 -U postgres -d postgres -c "
  SET ROLE vikha;
  CREATE FUNCTION public.made_after_the_load() RETURNS integer LANGUAGE sql AS 'SELECT 1';
  RESET ROLE;
  SELECT count(*) FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace
     AND (has_function_privilege('public', oid, 'EXECUTE') OR has_function_privilege('anon', oid, 'EXECUTE'))")"
if [[ "${open_functions}" != 0 ]]; then
  echo "restore: ${open_functions} functions of public may be run by a role other than the app's" >&2
  exit 1
fi
# shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
counts="$(row_counts "${NAME}" postgres)"
if [[ -z "${counts}" ]]; then
  echo "restore: ${dump##*/} loaded no table into public" >&2
  exit 1
fi
printf '%s\n' "${counts}" | sed 's/^/  /'
tables="$(printf '%s\n' "${counts}" | wc -l | tr -d ' ')"
rows="$(printf '%s\n' "${counts}" | awk '{ sum += $2 } END { print sum }')"
echo "restore: ${dump##*/} restores: ${tables} tables, ${rows} rows (1 file checked)"
