#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Makes a new copy's folder ready, once, from the release's bundle unpacked in it (INSTALL.md):
#   - .env from .env.example, with this folder's absolute path as VIKHA_FOLDER (the updater sees the folder there);
#   - secrets/db_password, secrets/db_admin_password and secrets/updater_secret: random, the person's own (secrets/
#     0700, the files 0600), never readable by this machine's other people;
#   - the folders team/, finance/ and backups/.
# With --from, the new copy is brought back from an old copy's folder instead (#366): its secrets (the key that
# seals the tokens among them), team, finance, dumps, settings and compose.override.yaml, with this folder; it then
# names the newest dump and the commands that load it before the first start. The data of an older release is moved to
# this bundle's by upgrade.sh, the last of them: it runs that release's steps and goes back when they fail (#375).
# In a folder that already has a .env (a copy set up before, by hand or without the updater) it adds only what the
# updater needs and the copy lacks: the three updater lines in .env and secrets/updater_secret. It never overwrites a
# copy's settings, secrets or data; a copy that has them all is left as it is.
#
# Who reads what. No root is needed, on macOS or Linux: compose's service `secret-copy` (compose.yaml) reads secrets/
# as root at every start and gives each secret, inside Docker, to the container user that reads it; `folder-copy` does
# the same with team/config.toml and finance/payments.json, again each time the person changes one.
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

# The folder as sed's replacement text: the characters sed reads there are escaped.
WRITTEN_FOLDER="$(printf '%s\n' "${FOLDER}" | sed -e 's/[&|\\]/\\&/g')"
RELEASE='^[0-9]+\.[0-9]+\.[0-9]+$'

# Fails, naming it, when the path is there and is not a plain file (a link, a folder).
check_plain() {
  if [[ -L "$1" || (-e "$1" && ! -f "$1") ]]; then
    echo "install: $1 is not a plain file" >&2
    exit 1
  fi
}

# The version the new copy starts on, into `starts_on`, and the command that starts it, into `start`. A dump is data of
# the version the old copy ran: a release older than this bundle's starts through upgrade.sh, a newer one is refused, a
# build that is no release (edge, local) starts as it is. With no dump there is no data: this bundle's version.
choose_start() {
  local old="$1" runs bundled newest
  runs="$(sed -n 's/^VIKHA_VERSION=//p' "${old}/.env" | tail -n 1)"
  bundled="$(sed -n 's/^VIKHA_VERSION=//p' "${FOLDER}/.env.example" | tail -n 1)"
  newest="$(printf '%s\n' "${runs}" "${bundled}" | sort -t . -k 1,1n -k 2,2n -k 3,3n | tail -n 1)"
  starts_on="${bundled}" start="docker compose up -d"
  compgen -G "${old}/backups/gantt-*.dump" > /dev/null || return 0
  if [[ "${runs}" =~ ${RELEASE} && "${bundled}" =~ ${RELEASE} && "${runs}" != "${bundled}" && "${newest}" == "${runs}" ]]; then
    echo "install: ${old} runs ${runs}, newer than this bundle's ${bundled}: unpack the bundle of ${runs} or a newer one" >&2
    exit 1
  fi
  starts_on="${runs}"
  if [[ "${runs}" =~ ${RELEASE} && "${runs}" != "${bundled}" ]]; then start="bash upgrade.sh ${bundled}"; fi
}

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

# The old copy's folders, its settings with this folder and the version it starts on, and the updater's parts.
bring_from() {
  if [[ ! -f "${FROM}/.env" || ! -d "${FROM}/secrets" ]]; then
    echo "install: ${FROM} holds no copy (.env and secrets/)" >&2
    exit 1
  fi
  old="$(cd "${FROM}" && pwd)"
  # Every secret a plain file, checked before any is taken; each is written new under umask 077 (0600, in a 0700
  # folder), never copied with the old copy's modes, so none is readable by others even if the run stops halfway.
  for found in "${old}/secrets/"* "${old}/compose.override.yaml"; do check_plain "${found}"; done
  choose_start "${old}"
  mkdir -p "${FOLDER}/secrets" "${FOLDER}/team" "${FOLDER}/finance" "${FOLDER}/backups"
  chmod 0700 "${FOLDER}/secrets"
  for found in "${old}/secrets/"*; do
    if [[ -f "${found}" ]]; then cat "${found}" > "${FOLDER}/secrets/${found##*/}"; fi
  done
  for part in team finance backups; do
    if [[ -d "${old}/${part}" ]]; then cp -pR "${old}/${part}/." "${FOLDER}/${part}/"; fi
  done
  if [[ -f "${old}/compose.override.yaml" ]]; then cat "${old}/compose.override.yaml" > "${FOLDER}/compose.override.yaml"; fi
  sed -e "s|^VIKHA_VERSION=.*|VIKHA_VERSION=${starts_on}|" -e "s|^VIKHA_FOLDER=.*|VIKHA_FOLDER=${WRITTEN_FOLDER}|" \
    "${old}/.env" > "${FOLDER}/.env"
  add_updater
  echo "install: ${FOLDER} is ready, brought from ${old}."
}

# Says how to take the key out of the old copy's container when its folder has none (a copy never started since 0.11.1
# keeps it in Docker alone): without it the new copy makes a key of its own, which opens none of the tokens in the dump.
warn_of_lost_key() {
  local quoted
  [[ ! -f "${old}/secrets/workspace.key" ]] || return 0
  quoted="$(printf '%q' "${old}")"
  {
    echo "install: ${old}/secrets/ holds no workspace.key, the key that opens the tokens kept in the data (the tracker's)."
    echo "install: before the first start take it out of the old copy's container, or the tokens are to be set again:"
    echo "(cd ${quoted} && docker compose cp gantt:/data/workspace.key secrets/workspace.key) &&" \
      "cat ${quoted}/secrets/workspace.key > secrets/workspace.key && chmod 600 secrets/workspace.key"
  } >&2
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
  warn_of_lost_key
  echo "install: load its newest data before the first start, in this folder:"
  echo "docker compose up -d --wait db"
  # shellcheck disable=SC2016 # printed for the person to run: the $ stay as written
  printf 'bash -c %s _ %s\n' "'source backups.sh; restore_into \"\$(docker compose ps -q db)\" \"\$1\" postgres --role=vikha'" "${dump}"
  echo "${start}"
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
sed "s|__FOLDER__|${WRITTEN_FOLDER}|" "${FOLDER}/.env.example" > "${FOLDER}/.env"

# The one address to open: https://<VIKHA_DOMAIN>, the domain compose gives OrbStack (deploy/compose.yaml).
DOMAIN="$(sed -n 's/^VIKHA_DOMAIN=//p' "${FOLDER}/.env" | tail -n 1)"
echo "install: ${FOLDER} is ready. The tracker and the team are set on the page, in Settings,"
echo "install: then start it: docker compose up -d, and open https://${DOMAIN:-vikha-team.local}"
