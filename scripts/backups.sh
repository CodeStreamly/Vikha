#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The workspace's database dumps, shared by scripts/restore.sh (the owner's one-command restore) and
# scripts/checks/restore_check.sh (the stage that proves the newest dump restores), and deploy/upgrade.sh's dump before
# an update and its way back. Sourced, never run.
#
# The dumps are what the `backup` service of apps/gantt/compose.yaml writes: `gantt-<date>.dump` once a day and
# `gantt-<date>-<time>-stop.dump` when the service is stopped, each a `pg_dump --format=custom --schema=public` of
# the app's schema. Their folder is VIKHA_BACKUPS: from the environment when set there (even empty), else from the
# workspace's apps/gantt/.env. Where that folder lies is the workspace's own choice; it is only checked to exist.
#
# A dump of one schema still carries the entries of the schema `public` itself (its creation, comment or grants);
# the target database has its own `public`, owned by someone else, so `restore_list` leaves those out of what
# pg_restore loads, whether the dump holds them or not.

# The value of one key in an env file, quotes taken off; empty when the key or the file is missing.
env_value() {
  local line value
  line="$(grep -s -E "^[[:space:]]*$1=" "$2" | tail -n 1 || true)"
  value="${line#*=}"
  value="${value%\"}" value="${value#\"}" value="${value%\'}" value="${value#\'}"
  printf '%s\n' "${value}"
}

# The dump folder: VIKHA_BACKUPS from the environment when set, else the line in <root>/apps/gantt/.env (a relative
# one from apps/gantt); "" if none.
backups_folder() {
  local root="$1" value
  if [[ -n "${VIKHA_BACKUPS+set}" ]]; then
    printf '%s\n' "${VIKHA_BACKUPS}"
    return 0
  fi
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  value="$(env_value VIKHA_BACKUPS "${root}/apps/gantt/.env")"
  # A relative folder is read from apps/gantt, as compose.yaml there reads it (the seeded development's ./.workspace).
  if [[ -n "${value}" && "${value}" != /* ]]; then value="${root}/apps/gantt/${value}"; fi
  printf '%s\n' "${value}"
}

# Fails, saying why, when the folder is missing.
check_folder() {
  local folder="$1"
  if [[ ! -d "${folder}" ]]; then
    printf 'No dump folder at %s (VIKHA_BACKUPS in apps/gantt/.env)\n' "${folder}" >&2
    return 1
  fi
}

# The newest gantt-*.dump in the folder by modification time; fails when there is none.
newest_dump() {
  local folder="$1" newest="" file
  for file in "${folder}"/gantt-*.dump; do
    [[ -f "${file}" ]] || continue
    if [[ -z "${newest}" || "${file}" -nt "${newest}" ]]; then newest="${file}"; fi
  done
  if [[ -z "${newest}" ]]; then
    printf 'No gantt-*.dump in %s: the backup service has not written one yet\n' "${folder}" >&2
    return 1
  fi
  printf '%s\n' "${newest}"
}

# When the dump was written, as local time (GNU and BSD date both read a file's time with -r).
dump_time() {
  date -r "$1" '+%Y-%m-%d %H:%M'
}

# Fails, saying when it was written, when the dump is more than two days old at the given time (seconds since the
# epoch): the backup service dumps once a day, so an older newest dump means it has stopped writing them.
check_fresh() {
  local dump="$1" now="$2" written shown
  written="$(date -r "${dump}" '+%s')"
  if (( now - written > 2 * 86400 )); then
    # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
    shown="$(dump_time "${dump}")"
    printf 'The newest dump %s was written %s, more than two days ago: %s\n' "${dump##*/}" "${shown}" \
      'the backup service is not writing dumps (docker compose ps, then its logs)' >&2
    return 1
  fi
}

# pg_restore's table of contents (stdin) without the entries of the schema `public` itself (stdout).
restore_list() {
  grep -v -E '^[0-9]+; [0-9]+ [0-9]+ (SCHEMA|COMMENT|ACL) - (SCHEMA )?public ' || true
}

# Loads a dump into the database `postgres` of a running Postgres container, in one transaction: all or nothing.
# Arguments: the container, the dump on this machine, the user to connect as, then pg_restore's own options.
# Owners and grants are never restored (--no-owner --no-acl): the loading role owns what it loads, and the dump's
# `ALTER DEFAULT PRIVILEGES FOR ROLE postgres` would be refused to the app's role and fail the whole load.
restore_into() {
  local container="$1" dump="$2" user="$3"
  shift 3
  docker cp "${dump}" "${container}:/tmp/vikha-restore.dump" >/dev/null
  local contents kept
  contents="$(docker exec "${container}" pg_restore --list /tmp/vikha-restore.dump)"
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  kept="$(restore_list <<< "${contents}")"
  docker exec -i "${container}" sh -c 'cat > /tmp/vikha-restore.list' <<< "${kept}"
  docker exec "${container}" pg_restore --username="${user}" --dbname=postgres --single-transaction \
    --use-list=/tmp/vikha-restore.list --no-owner --no-acl "$@" /tmp/vikha-restore.dump
  docker exec "${container}" rm -f /tmp/vikha-restore.dump /tmp/vikha-restore.list
}

# Every table of `public` with its exact row count, one `<table> <rows>` per line, in name order.
row_counts() {
  local container="$1" user="$2"
  docker exec "${container}" psql -X -q -At -F ' ' -U "${user}" -d postgres -c "
    SELECT table_name, (xpath('/row/c/text()', query_to_xml(
             format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text
      FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name"
}

# The rest is deploy/upgrade.sh's: it gives the copy's folder and versions and has `compose` and `healthy`, which
# these call. They lie here, not in a file of their own: an older copy's upgrade.sh brings only the files it knows,
# and this is one of them.

# The files named after the two folders put from the first into the second, those the first holds, each by a rename: a
# running upgrade.sh keeps its own copy.
put_files() {
  local from="$1" into="$2" name
  shift 2
  for name in "$@"; do
    [[ -f "${from}/${name}" ]] || continue
    cp -p "${from}/${name}" "${into}/.${name}.upgrade"
    mv "${into}/.${name}.upgrade" "${into}/${name}"
  done
}

# The app's schema dumped by the copy's backup service into the folder's backups/, before the version given; prints
# the dump's path on this machine.
take_dump() {
  local folder="$1" name
  name="gantt-$(date +%Y-%m-%d-%H%M%S)-before-$2.dump"
  compose exec -T backup pg_dump --format=custom --schema=public --file="/backups/${name}" >&2
  [[ -s "${folder}/backups/${name}" ]] ||
    { echo "upgrade: the dump ${name} is not in ${folder}/backups; nothing was changed" >&2 && return 1; }
  printf '%s\n' "${folder}/backups/${name}"
}

# The dump loaded back into an emptied `public` (as the app's role), then the previous version's image started again.
roll_back() {
  local dump="$1" previous="$2" db
  echo "upgrade: going back to ${previous} and the dump ${dump##*/}" >&2
  compose stop gantt
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  db="$(compose ps -q db)"
  docker exec "${db}" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -c "DROP SCHEMA public CASCADE;
    CREATE SCHEMA public AUTHORIZATION pg_database_owner; GRANT USAGE ON SCHEMA public TO PUBLIC;
    GRANT USAGE, CREATE ON SCHEMA public TO vikha;"
  restore_into "${db}" "${dump}" postgres --role=vikha
  compose up -d gantt
  healthy "${previous}"
}
