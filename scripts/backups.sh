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

# What stands before and after a key in an env file's line, as Compose reads it (for sed -E and grep -E), and what a
# release's tag looks like: for upgrade.sh and install.sh too.
ENV_KEY='^[[:space:]]*(export[[:space:]]+)?' ENV_IS='[[:space:]]*[=:]'
DAY='[0-9]{4}-[0-9]{2}-[0-9]{2}' # in a dump's name
# shellcheck disable=SC2034 # read by the two scripts that source this file
RELEASE='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$'

# The value of one key in an env file as Compose reads it: the last line's, no quotes, spaces or CR around it, no comment
# after a space; empty with no such key or file, and, by this reader's own choice, for a comment alone after the sign.
env_value() {
  [[ -f "$2" ]] || return 0
  LC_ALL=C sed -n -E -e "s/${ENV_KEY}$1${ENV_IS}//; t value" -e d -e ':value' \
    -e 's/^[[:space:]]*"([^"]*)".*/\1/; t shown' -e "s/^[[:space:]]*'([^']*)'.*/\1/; t shown" \
    -e 's/[[:space:]]+#.*//; s/^[[:space:]]+//; s/[[:space:]]+$//' -e ':shown' -e p "$2" | tail -n 1 || true
}

# The dump folder: VIKHA_BACKUPS from the environment when set, else the line in <root>/apps/gantt/.env (a relative
# one from apps/gantt); "" if none.
backups_folder() {
  local root="$1" value
  if [[ -n "${VIKHA_BACKUPS+set}" ]]; then printf '%s\n' "${VIKHA_BACKUPS}" && return; fi
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  value="$(env_value VIKHA_BACKUPS "${root}/apps/gantt/.env")"
  # A relative folder is read from apps/gantt, as compose.yaml there reads it (development's ./.workspace).
  if [[ -n "${value}" && "${value}" != /* ]]; then value="${root}/apps/gantt/${value}"; fi
  printf '%s\n' "${value}"
}

# Fails, saying why, when the folder is missing.
check_folder() {
  [[ -d "$1" ]] || { printf 'No dump folder at %s (VIKHA_BACKUPS in apps/gantt/.env)\n' "$1" >&2 && return 1; }
}

# The newest of the backup service's dumps, or with a second argument `before` of those upgrade.sh made; fails when there
# is none. The name decides alone: a copied folder has every file's time from the moment of the copy. Within a day the last
# stop's wins over the daily one: it is the last data of its run, and a daily dump written after a stop of its day is
# written right after the next start (`last=` in deploy/compose.yaml is empty there), with practically the same data.
newest_dump() {
  local newest="" its="" file kind='(-[0-9]{6}-stop)?'
  [[ "${2:-}" != before ]] || kind='-[0-9]{6}-before-.+'
  for file in "$1"/gantt-*.dump; do
    if [[ -f "${file}" && "${file##*/}" =~ ^gantt-(${DAY}${kind})\.dump$ && "${BASH_REMATCH[1]}" > "${its}" ]]; then
      newest="${file}" its="${BASH_REMATCH[1]}"
    fi
  done
  [[ -n "${newest}" ]] ||
    { printf 'No gantt-*.dump in %s: the backup service has not written one yet\n' "$1" >&2 && return 1; }
  printf '%s\n' "${newest}"
}

# The day in a dump's name, whoever wrote it: what a person is told, for the file's time may be that of a copy.
dump_day() {
  if [[ "${1##*/}" =~ ^gantt-(${DAY}) ]]; then echo "${BASH_REMATCH[1]}"; else echo "a day its name does not say"; fi
}

# Fails, saying when it was written, when the dump is more than two days old at the given time (seconds since the
# epoch): the backup service dumps once a day, so an older newest dump means it has stopped writing them.
check_fresh() {
  local dump="$1" now="$2" written shown
  written="$(date -r "${dump}" '+%s')"
  if (( now - written > 2 * 86400 )); then
    shown="$(date -r "${dump}" '+%Y-%m-%d %H:%M')"
    printf 'The newest dump %s was written %s, more than two days ago: %s\n' "${dump##*/}" "${shown}" \
      'the backup service is not writing dumps (docker compose ps, then its logs)' >&2
    return 1
  fi
}

# pg_restore's table of contents (stdin) without the entries of the schema `public` itself (stdout).
restore_list() {
  grep -v -E '^[0-9]+; [0-9]+ [0-9]+ (SCHEMA|COMMENT|ACL) - (SCHEMA )?public ' || true
}

# The privileges of the functions and sequences in `public`, and of the functions made there later: the statements of
# migration 20261217190242, which a dump that records it as run does not bring back (a load leaves its grants out).
privileges_of_public() {
  cat << 'SQL'
revoke execute on all functions in schema public from public;
alter default privileges revoke execute on functions from public;
do $$
declare
    role_name text;
begin
    for role_name in select rolname from pg_roles where rolname in ('anon', 'authenticated') loop
        execute format('revoke all on all functions in schema public from %I', role_name);
        execute format('revoke all on all sequences in schema public from %I', role_name);
    end loop;
end
$$;
SQL
}

# Loads a dump into the database `postgres` of a running Postgres container and sets the privileges above, in one
# transaction: all or nothing. pg_restore writes the dump as SQL, beginning with --role's SET ROLE, and psql runs it
# and, in the same session and so as the same role, the privileges.
# Arguments: the container, the dump on this machine, the user to connect as, then pg_restore's own options.
# Owners and grants are never restored (--no-owner --no-acl): the loading role owns what it loads, and the dump's
# `ALTER DEFAULT PRIVILEGES FOR ROLE postgres` would be refused to the app's role and fail the whole load.
# Each step returns its own failure: install.sh prints this call for a shell that does not stop at an error.
restore_into() {
  local container="$1" dump="$2" user="$3"
  shift 3
  docker cp "${dump}" "${container}:/tmp/vikha-restore.dump" >/dev/null || return 1
  local contents kept privileges
  contents="$(docker exec "${container}" pg_restore --list /tmp/vikha-restore.dump)" || return 1
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function returns its failure itself
  kept="$(restore_list <<< "${contents}")"
  docker exec -i "${container}" sh -c 'cat > /tmp/vikha-restore.list' <<< "${kept}" || return 1
  docker exec "${container}" pg_restore --use-list=/tmp/vikha-restore.list --no-owner --no-acl "$@" \
    --file=/tmp/vikha-restore.sql /tmp/vikha-restore.dump || return 1
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  privileges="$(privileges_of_public)"
  docker exec -i "${container}" psql -X -q -v ON_ERROR_STOP=1 --username="${user}" --dbname=postgres \
    --single-transaction --file=/tmp/vikha-restore.sql --file=- <<< "${privileges}" > /dev/null || return 1
  docker exec "${container}" rm -f /tmp/vikha-restore.dump /tmp/vikha-restore.list /tmp/vikha-restore.sql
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

# The release's bundle, for a copy run from its folder's own files. These read upgrade.sh's own settings (VERSION,
# FOLDER, PREVIOUS, STAGE, IMAGE, EDGE, BUNDLE_URL, BUNDLE_FILES) and set KEPT and WHY_KEPT for it.

# A version's bundle unpacked into a folder: an edge build's as its updater image holds it, a release's from GitHub.
# shellcheck disable=SC2153,SC2154 # the settings are upgrade.sh's
unpack_bundle() {
  mkdir -p "$2"
  if [[ "$1" =~ ${EDGE} ]]; then
    docker run --rm --entrypoint tar "${IMAGE}:$1-updater" -c -C /app/deploy/bundle . > "$2.tar" &&
      tar -xf "$2.tar" -C "$2"
  else
    curl --silent --fail --location --max-time 300 --output "$2.tar.gz" "${BUNDLE_URL//"${VERSION}"/$1}" &&
      tar -xzf "$2.tar.gz" -C "$2"
  fi
}

# The new version's bundle in the stage's new/, the version written in (an edge build's names @VERSION@); nothing in the
# folder is touched.
# shellcheck disable=SC2153,SC2154 # the settings are upgrade.sh's
fetch_bundle() {
  local name missing="fetch the release's bundle ${BUNDLE_URL}"
  [[ "${VERSION}" =~ ${EDGE} ]] && missing="take the bundle out of ${IMAGE}:${VERSION}-updater"
  mkdir -p "${STAGE}/old"
  # shellcheck disable=SC2310 # a failure is answered in the same line
  unpack_bundle "${VERSION}" "${STAGE}/new" ||
    { echo "upgrade: could not ${missing}; nothing was changed" >&2 && return 1; }
  for name in "${BUNDLE_FILES[@]}" upgrade-manifest.json; do
    [[ -f "${STAGE}/new/${name}" ]] ||
      { echo "upgrade: the release's bundle lacks ${name}; nothing was changed" >&2 && return 1; }
  done
  sed "s/@VERSION@/${VERSION}/g" "${STAGE}/new/.env.example" > "${STAGE}/new/.env.example.upgrade"
  mv "${STAGE}/new/.env.example.upgrade" "${STAGE}/new/.env.example"
}

# Whether the team edited the folder's compose.yaml: it differs from the one of the bundle the folder's files came from,
# which their .env.example names (else the version run); a file only of an older release does not. Sets the name an
# edited one is kept under, and why; one that cannot be compared is kept too, never dropped.
# shellcheck disable=SC2153,SC2154 # the settings are upgrade.sh's
check_edited() {
  local origin
  cmp -s "${FOLDER}/compose.yaml" "${STAGE}/new/compose.yaml" && return
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  origin="$(env_value VIKHA_VERSION "${FOLDER}/.env.example")"
  origin="${origin:-${PREVIOUS}}"
  # shellcheck disable=SC2310 # a bundle that cannot be had is answered in the same line
  unpack_bundle "${origin}" "${STAGE}/origin" || WHY_KEPT="could not be compared with the one ${origin} brought"
  cmp -s "${FOLDER}/compose.yaml" "${STAGE}/origin/compose.yaml" && return
  KEPT="compose.yaml.$(date +%Y-%m-%d-%H%M%S)-before-${VERSION}"
}

# The folder's files kept in the stage's old/, the new ones put in, and the new install.sh run on the folder.
take_bundle() {
  local name
  for name in "${BUNDLE_FILES[@]}"; do
    [[ ! -f "${FOLDER}/${name}" ]] || cp -p "${FOLDER}/${name}" "${STAGE}/old/${name}" || return 1
  done
  if [[ -n "${KEPT}" ]]; then
    cp -p "${FOLDER}/compose.yaml" "${FOLDER}/${KEPT}" || return 1
    echo "upgrade: compose.yaml ${WHY_KEPT}: it is kept as ${KEPT}; put its changes into compose.override.yaml, which every update keeps"
  fi
  put_files "${STAGE}/new" "${FOLDER}" "${BUNDLE_FILES[@]}"
  bash "${FOLDER}/install.sh" "${FOLDER}"
}
