#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Makes a new copy's folder ready, once, from the release's bundle unpacked in it (INSTALL.md):
#   - .env from .env.example, with this folder's absolute path as VIKHA_FOLDER (the updater sees the folder there);
#   - secrets/db_password, secrets/db_admin_password and secrets/updater_secret: random, readable only by the
#     containers' users that read them (below), never by this machine's other people;
#   - the folders team/, finance/ and backups/.
# A folder that already has a .env is left alone: the script never overwrites a copy's settings or secrets.
#
# Who reads what. Compose mounts a `file:` secret into the container as a read-only bind mount of the host file, so
# the container sees the host file's owner and mode; the long syntax's uid, gid and mode are ignored outside Swarm
# (docker/compose pkg/compose/create.go buildContainerSecretMounts, pkg/compose/secrets.go
# fileReferenceOverridesIgnored). So the files themselves are given to the readers' numeric ids:
#   db_admin_password  999:999     0400  postgres in the db image (postgres:17: uid 999, gid 999)
#   db_password        999:10001   0440  postgres, and the app (uid 10001, gid 10001, apps/gantt/Dockerfile)
#   updater_secret     10001:10001 0400  the app
#   secrets/           you:10001   0750  the app reads the folder through its /secrets mount
# The backup service and the updater run as root in their containers and read them as root does. Giving files to
# other ids needs root: the script asks sudo for the chown when it is not run as root.
#
#   bash install.sh [<the copy's folder>, the current one by default]
set -euo pipefail
umask 077

FOLDER="$(cd "${1:-.}" && pwd)"
POSTGRES_ID=999
APP_ID=10001
RUNNER_ID="$(id -u)"

if [[ -e "${FOLDER}/.env" ]]; then
  echo "install: ${FOLDER}/.env exists: this folder is a copy already; nothing was changed" >&2
  exit 1
fi
if [[ ! -f "${FOLDER}/.env.example" || ! -f "${FOLDER}/compose.yaml" ]]; then
  echo "install: ${FOLDER} holds no unpacked vikha-deploy bundle (.env.example, compose.yaml)" >&2
  exit 1
fi

# Run as root: directly when the script is, else through sudo.
as_root() {
  if [[ "${RUNNER_ID}" -eq 0 ]]; then "$@"; else sudo "$@"; fi
}

mkdir -p "${FOLDER}/secrets" "${FOLDER}/team" "${FOLDER}/finance" "${FOLDER}/backups"
for name in db_password db_admin_password updater_secret; do
  openssl rand -base64 32 | tr -d '\n' > "${FOLDER}/secrets/${name}"
done
chmod 0400 "${FOLDER}/secrets/db_admin_password" "${FOLDER}/secrets/updater_secret"
chmod 0440 "${FOLDER}/secrets/db_password"
chmod 0750 "${FOLDER}/secrets"
echo "install: giving the secrets to the containers' users (needs root)"
as_root chown "${POSTGRES_ID}:${POSTGRES_ID}" "${FOLDER}/secrets/db_admin_password"
as_root chown "${POSTGRES_ID}:${APP_ID}" "${FOLDER}/secrets/db_password"
as_root chown "${APP_ID}:${APP_ID}" "${FOLDER}/secrets/updater_secret"
as_root chgrp "${APP_ID}" "${FOLDER}/secrets"
sed "s|__FOLDER__|${FOLDER}|" "${FOLDER}/.env.example" > "${FOLDER}/.env"

# The one address to open: https://<VIKHA_DOMAIN>, the domain compose gives OrbStack (deploy/compose.yaml).
DOMAIN="$(sed -n 's/^VIKHA_DOMAIN=//p' "${FOLDER}/.env" | tail -n 1)"
echo "install: ${FOLDER} is ready. Fill in .env, team/config.toml and secrets/confluence.env (INSTALL.md),"
echo "install: then start it: docker compose up -d, and open https://${DOMAIN:-vikha-team.local}"
