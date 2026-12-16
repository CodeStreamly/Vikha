#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The app's own role in the local Supabase Postgres (VK-15): `vikha`, a login with no superuser, no CREATEDB, no
# CREATEROLE and no BYPASSRLS. It may create tables in `public` (our migrations run as it at start) and owns them;
# Supabase's schemas (auth, storage, ...) stay Supabase's and are not granted to it. Its tables get none of the
# default grants Supabase gives `anon` and `authenticated`, so the Data API serves none of them.
#
# The password is apps/gantt/.secrets/db_password (git ignores it), the same Docker secret the app and the backup
# read. It goes to psql on stdin, never on a command line, and statement logging is off for this session so the
# server log never holds it. Safe to run again: it only creates what is missing and resets the password.
#
#   bash apps/gantt/supabase/app-role.sh        after `supabase start --workdir apps/gantt`, once per new stack
set -euo pipefail

GANTT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SECRET="${GANTT}/.secrets/db_password"
CONTAINER="${VIKHA_SUPABASE_DB:-supabase_db_vikha-dev}"

if [[ ! -s "${SECRET}" ]]; then
  printf 'No password at %s: mkdir -p .secrets && openssl rand -base64 32 | tr -d "\\n" > .secrets/db_password\n' \
    "${SECRET}" >&2
  exit 1
fi

password="$(<"${SECRET}")"
{
  printf '\\set ON_ERROR_STOP on\n'
  printf '\\set pw %s\n' "${password}"
  # shellcheck disable=SC2016 # psql variables, not shell ones
  printf '%s\n' \
    "SET log_statement = 'none';" \
    "SELECT 'CREATE ROLE vikha LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS NOREPLICATION'" \
    "  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'vikha') \\gexec" \
    "SELECT format('ALTER ROLE vikha PASSWORD %L', :'pw') \\gexec" \
    "GRANT CONNECT ON DATABASE postgres TO vikha;" \
    "GRANT USAGE, CREATE ON SCHEMA public TO vikha;" \
    "SELECT 'Role vikha ready' AS done;"
} | docker exec -i "${CONTAINER}" psql -X -q -At -U supabase_admin -d postgres
