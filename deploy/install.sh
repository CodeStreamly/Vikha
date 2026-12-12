#!/usr/bin/env bash
# Makes a new copy's folder ready, once, from the release's bundle unpacked in it (INSTALL.md):
#   - .env from .env.example, with this folder's absolute path as VIKHA_FOLDER (the updater sees the folder there);
#   - secrets/db_password, secrets/db_admin_password and secrets/updater_secret: random, readable by the containers;
#   - the folders team/, finance/ and backups/.
# A folder that already has a .env is left alone: the script never overwrites a copy's settings or secrets.
#
#   bash install.sh [<the copy's folder>, the current one by default]
set -euo pipefail

FOLDER="$(cd "${1:-.}" && pwd)"

if [[ -e "${FOLDER}/.env" ]]; then
  echo "install: ${FOLDER}/.env exists: this folder is a copy already; nothing was changed" >&2
  exit 1
fi
if [[ ! -f "${FOLDER}/.env.example" || ! -f "${FOLDER}/compose.yaml" ]]; then
  echo "install: ${FOLDER} holds no unpacked vikha-deploy bundle (.env.example, compose.yaml)" >&2
  exit 1
fi

mkdir -p "${FOLDER}/secrets" "${FOLDER}/team" "${FOLDER}/finance" "${FOLDER}/backups"
for name in db_password db_admin_password updater_secret; do
  if [[ ! -s "${FOLDER}/secrets/${name}" ]]; then
    openssl rand -base64 32 | tr -d '\n' > "${FOLDER}/secrets/${name}"
  fi
  # Read by the containers' own users (postgres, the app's), not by this machine's other people.
  chmod 644 "${FOLDER}/secrets/${name}"
done
chmod 711 "${FOLDER}/secrets"
sed "s|__FOLDER__|${FOLDER}|" "${FOLDER}/.env.example" > "${FOLDER}/.env"

echo "install: ${FOLDER} is ready. Fill in .env, team/config.toml and secrets/confluence.env (INSTALL.md),"
echo "install: then start it: docker compose up -d"
