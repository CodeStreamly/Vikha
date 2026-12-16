#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Makes a new copy's folder ready, once, from the release's bundle unpacked in it (INSTALL.md):
#   - .env from .env.example, with this folder's absolute path as VIKHA_FOLDER (the updater sees the folder there);
#   - secrets/db_password, secrets/db_admin_password and secrets/updater_secret: random, the person's own (secrets/
#     0700, the files 0600), never readable by this machine's other people;
#   - the folders team/, finance/ and backups/.
# In a folder that already has a .env (a copy set up before, by hand or without the updater) it adds only what the
# updater needs and the copy lacks: the three updater lines in .env and secrets/updater_secret. It never overwrites a
# copy's settings, secrets or data; a copy that has them all is left as it is.
#
# Who reads what. No root is needed, on macOS or Linux: compose's service `secret-copy` (compose.yaml) reads secrets/
# as root at every start and gives each secret, inside Docker, to the container user that reads it.
#
#   bash install.sh [<the copy's folder>, the current one by default]
set -euo pipefail
umask 077

FOLDER="$(cd "${1:-.}" && pwd)"

if [[ ! -f "${FOLDER}/.env.example" || ! -f "${FOLDER}/compose.yaml" ]]; then
  echo "install: ${FOLDER} holds no unpacked vikha-deploy bundle (.env.example, compose.yaml)" >&2
  exit 1
fi

# A copy already: add only what the updater needs and the copy lacks; never change a setting, a secret or the data.
if [[ -e "${FOLDER}/.env" ]]; then
  added=()
  for setting in COMPOSE_PROFILES=updater "VIKHA_FOLDER=${FOLDER}" VIKHA_UPDATER_URL=http://updater:8090; do
    grep -q "^${setting%%=*}=" "${FOLDER}/.env" || added+=("${setting}")
  done
  if [[ ${#added[@]} -gt 0 ]]; then
    printf '\n# The updater, the Settings button'"'"'s «Update to …», added by install.sh.\n' >> "${FOLDER}/.env"
    printf '%s\n' "${added[@]}" >> "${FOLDER}/.env"
  fi
  secret="${FOLDER}/secrets/updater_secret"
  if [[ ! -e "${secret}" ]]; then
    mkdir -p "${FOLDER}/secrets"
    openssl rand -base64 32 | tr -d '\n' > "${secret}"
    chmod 0600 "${secret}"
    added+=(updater_secret)
  fi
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
