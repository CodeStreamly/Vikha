#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Makes a new copy's folder ready, once, from the release's bundle unpacked in it (INSTALL.md):
#   - .env from .env.example, with this folder's absolute path as VIKHA_FOLDER (the updater sees the folder there);
#   - secrets/db_password, secrets/db_admin_password and secrets/updater_secret: random, the person's own (secrets/
#     0700, the files 0600), never readable by this machine's other people;
#   - the folders team/, finance/ and backups/.
# With --from, the new copy is brought back from an old copy's folder instead (#366): its secrets (the key that
# seals the tokens among them), team, finance, dumps and settings, with this folder and this bundle's version; it
# then names the newest dump and the commands that load it before the first start.
# In a folder that already has a .env (a copy set up before, by hand or without the updater) it adds only what the
# updater needs and the copy lacks: the three updater lines in .env and secrets/updater_secret. It never overwrites a
# copy's settings, secrets or data; a copy that has them all is left as it is.
#
# Who reads what. No root is needed, on macOS or Linux: compose's service `secret-copy` (compose.yaml) reads secrets/
# as root at every start and gives each secret, inside Docker, to the container user that reads it.
#
#   bash install.sh [<the copy's folder>, the current one by default] [--from <an old copy's folder>]
set -euo pipefail
umask 077

TARGET=.
FROM=
while [[ $# -gt 0 ]]; do
  case "$1" in
    --from)
      FROM="${2:?install: --from needs the folder of an old copy}"
      shift 2
      ;;
    *)
      TARGET="$1"
      shift
      ;;
  esac
done
FOLDER="$(cd "${TARGET}" && pwd)"

if [[ ! -f "${FOLDER}/.env.example" || ! -f "${FOLDER}/compose.yaml" ]]; then
  echo "install: ${FOLDER} holds no unpacked vikha-deploy bundle (.env.example, compose.yaml)" >&2
  exit 1
fi

# The updater's lines and secret, each only when the copy lacks it; names what it added in `added`.
add_updater() {
  added=()
  for setting in COMPOSE_PROFILES=updater "VIKHA_FOLDER=${FOLDER}" VIKHA_UPDATER_URL=http://updater:8090; do
    grep -q "^${setting%%=*}=" "${FOLDER}/.env" || added+=("${setting}")
  done
  if [[ ${#added[@]} -gt 0 ]]; then
    printf '\n# The updater, the Settings button'"'"'s «Update to …», added by install.sh.\n' >> "${FOLDER}/.env"
    printf '%s\n' "${added[@]}" >> "${FOLDER}/.env"
  fi
  local secret="${FOLDER}/secrets/updater_secret"
  if [[ ! -e "${secret}" ]]; then
    mkdir -p "${FOLDER}/secrets"
    openssl rand -base64 32 | tr -d '\n' > "${secret}"
    chmod 0600 "${secret}"
    added+=(updater_secret)
  fi
}

# The old copy's folders, its settings with this folder and this bundle's version, and the updater's parts.
bring_from() {
  local old version
  if [[ ! -f "${FROM}/.env" || ! -d "${FROM}/secrets" ]]; then
    echo "install: ${FROM} holds no copy (.env and secrets/)" >&2
    exit 1
  fi
  old="$(cd "${FROM}" && pwd)"
  # Every secret a plain file, checked before any is taken; each is written new under umask 077 (0600, in a 0700
  # folder), never copied with the old copy's modes, so none is readable by others even if the run stops halfway.
  for found in "${FROM}/secrets/"*; do
    if [[ -L "${found}" || (-e "${found}" && ! -f "${found}") ]]; then
      echo "install: ${found} is not a plain file" >&2
      exit 1
    fi
  done
  mkdir -p "${FOLDER}/secrets" "${FOLDER}/team" "${FOLDER}/finance" "${FOLDER}/backups"
  chmod 0700 "${FOLDER}/secrets"
  for found in "${old}/secrets/"*; do
    if [[ -f "${found}" ]]; then cat "${found}" > "${FOLDER}/secrets/${found##*/}"; fi
  done
  for part in team finance backups; do
    if [[ -d "${old}/${part}" ]]; then cp -pR "${old}/${part}/." "${FOLDER}/${part}/"; fi
  done
  version="$(grep '^VIKHA_VERSION=' "${FOLDER}/.env.example")"
  sed -e "s|^VIKHA_VERSION=.*|${version}|" -e "s|^VIKHA_FOLDER=.*|VIKHA_FOLDER=${FOLDER}|" "${old}/.env" > "${FOLDER}/.env"
  add_updater
  echo "install: ${FOLDER} is ready, brought from ${old}."
}

# The newest dump in backups/, by when it was written, into `dump`; empty when there is none.
newest_dump() {
  local newest=
  for found in "${FOLDER}"/backups/gantt-*.dump; do
    [[ -e "${found}" ]] || continue
    if [[ -z "${newest}" || "${found}" -nt "${newest}" ]]; then newest="${found}"; fi
  done
  dump="${newest#"${FOLDER}/"}"
}

if [[ -n "${FROM}" ]]; then
  if [[ -e "${FOLDER}/.env" ]]; then
    echo "install: ${FOLDER} is a copy already; --from needs a new folder" >&2
    exit 1
  fi
  bring_from
  newest_dump
  if [[ -z "${dump}" ]]; then
    echo "install: the old copy left no dump in backups/; start it as a new one: docker compose up -d"
    exit 0
  fi
  echo "install: load its newest data before the first start, in this folder:"
  echo "docker compose up -d --wait db"
  # shellcheck disable=SC2016 # printed for the person to run: the $ stay as written
  printf 'bash -c %s _ %s\n' "'source backups.sh; restore_into \"\$(docker compose ps -q db)\" \"\$1\" postgres --role=vikha'" "${dump}"
  echo "docker compose up -d"
  exit 0
fi

# A copy already: add only what the updater needs and the copy lacks; never change a setting, a secret or the data.
if [[ -e "${FOLDER}/.env" ]]; then
  add_updater
  if [[ ${#added[@]} -eq 0 ]]; then
    echo "install: this copy has everything; nothing was changed"
  else
    echo "install: restart the copy to start what was added: docker compose up -d"
  fi
  exit 0
fi

mkdir -p "${FOLDER}/secrets" "${FOLDER}/team" "${FOLDER}/finance" "${FOLDER}/backups"
for name in db_password db_admin_password updater_secret; do
  openssl rand -base64 32 | tr -d '\n' > "${FOLDER}/secrets/${name}"
done
chmod 0600 "${FOLDER}/secrets/"{db_password,db_admin_password,updater_secret}
chmod 0700 "${FOLDER}/secrets"
sed "s|__FOLDER__|${FOLDER}|" "${FOLDER}/.env.example" > "${FOLDER}/.env"

# The one address to open: https://<VIKHA_DOMAIN>, the domain compose gives OrbStack (deploy/compose.yaml).
DOMAIN="$(sed -n 's/^VIKHA_DOMAIN=//p' "${FOLDER}/.env" | tail -n 1)"
echo "install: ${FOLDER} is ready. Fill in .env, team/config.toml and secrets/confluence.env (INSTALL.md),"
echo "install: then start it: docker compose up -d, and open https://${DOMAIN:-vikha-team.local}"
