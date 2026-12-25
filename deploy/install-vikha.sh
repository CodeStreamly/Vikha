#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Installs Vikha on this machine with one command and opens it in the browser (#710): the bundle of the release this
# script came with, unpacked into the copy's folder, install.sh run there, the copy started and waited for. It asks
# nothing; what it cannot settle stops it and it names the option to give. INSTALL.md has the line that runs it.
# Run again where the copy is installed, it downloads nothing and changes nothing: it starts the copy and opens it.
#
#   --folder <folder>   the copy's folder; ~/vikha by default
#   --port <port>       the port on this machine; 63300 by default, or the next free one, which it names
#   --address <name>    the copy's own address, a `.local` name; vikha.local by default
#   --name <name>       what Docker keeps the copy's data under (the compose project); vikha by default
#   --from <folder>     an old copy's folder to bring back: its data, key and settings (install.sh --from)
#
# Three files of its own in the copy's folder carry a run that was cut off to the next one (install-checks.sh →
# prepare_folder). Nothing runs before the last line is read.
# shellcheck disable=SC2310 # a function called as a condition here only answers, or stops the run itself
set -euo pipefail

# The release this script came with, written in by scripts/bundle.sh.
RELEASED=@VERSION@
GUIDE="https://github.com/codestreamly/vikha/blob/main/deploy/INSTALL.md"

say() { printf 'install-vikha: %s\n' "$@"; }

stop() { say "$@" >&2 && exit 1; }

refuse_options() {
  say "$1" "the options: --folder <folder>, --port <port>, --address <name>.local, --name <name>, --from <folder>" >&2
  exit 2
}

read_options() {
  folder="${HOME}/vikha" port='' address='' name='' from='' given=$#
  while [[ $# -gt 0 ]]; do
    [[ $# -ge 2 && -n "$2" ]] || refuse_options "$1 is no option, or its value is missing"
    case "$1" in
      --folder) folder="$2" ;;
      --port) port="$2" ;;
      --address) address="$2" ;;
      --name) name="$2" ;;
      --from) from="$2" ;;
      *) refuse_options "$1 is no option" ;;
    esac
    shift 2
  done
  [[ -z "${port}" || ("${port}" =~ ^[1-9][0-9]{0,4}$ && "${port}" -le 65535) ]] || refuse_options "${port} is no port"
  [[ -z "${address}" || "${address}" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.local$ ]] ||
    refuse_options "${address} is no address of a copy: a name that ends in .local, in lower case, such as acme.local"
  [[ -z "${name}" || "${name}" =~ ^[a-z0-9][a-z0-9_-]*$ ]] ||
    refuse_options "Docker takes no name ${name}: lower-case letters, digits, - and _, such as vikha-acme"
  [[ "${folder}" == /* ]] || folder="${PWD}/${folder}"
}

check_tools() {
  local tool
  [[ "${RELEASED}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] ||
    stop "this script is not a release's, so it knows no version to install; nothing was changed" \
      "run the line of ${GUIDE}#install"
  for tool in docker curl tar openssl; do
    command -v "${tool}" > /dev/null ||
      stop "this machine has no ${tool} (Docker: OrbStack, Docker Desktop or Docker Engine)" \
        "install it, then run the same command again"
  done
  docker compose version > /dev/null || stop "Docker here has no compose; install it, then run the same command again"
}

# Whether an env file is Vikha's: it names the version the copy runs (a clone's .env.example only holds a place for it).
names_vikha() {
  [[ -f "$1" ]] && grep -q -E '^[[:space:]]*(export[[:space:]]+)?VIKHA_VERSION[[:space:]]*[=:][[:space:]]*["'\'']?[0-9a-z]' "$1"
}

# The folder is free: not there, empty but for this script, begun by a run cut off, or a bundle that was never set up.
check_place() {
  local found
  if [[ ! -e "${folder}" || -f "${folder}/.vikha-installing" ]]; then return 0; fi
  found="$(ls -A "${folder}")"
  if [[ -z "${found}" || "${found}" == install-vikha.sh ]]; then return 0; fi
  if [[ ! -e "${folder}/.env" ]] && names_vikha "${folder}/.env.example"; then return 0; fi
  stop "${folder} holds something else already; nothing was changed" "run the same command with --folder <another folder>"
}

# The bundle of this script's own release, unpacked into the temporary folder, and what it settles a new copy with.
fetch_release() {
  local bundle="vikha-deploy-${RELEASED}.tar.gz" part
  say "downloading ${bundle}"
  mkdir "${work}/bundle"
  { curl --proto '=https' --connect-timeout 20 --retry 3 -fsSL -o "${work}/bundle.tar.gz" \
    "https://github.com/codestreamly/vikha/releases/download/vikha-v${RELEASED}/${bundle}" &&
    tar -xzf "${work}/bundle.tar.gz" -C "${work}/bundle"; } ||
    stop "Vikha could not be downloaded; nothing was changed. Run the same command again in a few minutes"
  for part in backups.sh install-checks.sh install-from.sh install.sh; do
    [[ -f "${work}/bundle/${part}" ]] ||
      stop "the download of Vikha ${RELEASED} lacks ${part}; nothing was changed. Run the line of ${GUIDE}#install"
  done
  # shellcheck source=scripts/backups.sh
  source "${work}/bundle/backups.sh"
  # shellcheck source=deploy/install-checks.sh
  source "${work}/bundle/install-checks.sh"
  # shellcheck source=deploy/install-from.sh
  source "${work}/bundle/install-from.sh"
}

# What Docker holds: every volume, and every container, running or stopped, with what is known of it.
read_docker() {
  local shape='{{.State}}|{{.Label "com.docker.compose.project"}}|{{.Label "dev.orbstack.domains"}}'
  shape+='|{{.Label "com.docker.compose.project.working_dir"}}|{{.Names}}'
  { containers="$(docker ps --all --format "${shape}")" && volumes="$(docker volume ls --format '{{.Name}}')"; } ||
    stop "Docker does not answer; nothing was changed" "start Docker, then run the same command again"
}

# What a run that was cut off was asked: the old copy's folder (`begun`) and the name (`asked`). One folder is refused.
check_apart() {
  begun="$(sed -n 1p "${folder}/.vikha-installing" 2> /dev/null || true)"
  asked="$(sed -n 2p "${folder}/.vikha-installing" 2> /dev/null || true)"
  [[ ! "${from:-${begun}}" -ef "${folder}" ]] ||
    stop "the old copy's folder and the new one's are one folder, ${folder}; nothing was changed" \
      "run the same command with --from ${folder} --folder <another folder>"
}

# Whether the folder holds a copy: its .env is Vikha's and no run was cut off there, or Docker has containers of it. That
# one was started, so it is somebody's: what a cut-off run left goes, and what the copy lacks is never made anew. In a
# folder a run was cut off in, containers of another name are an earlier copy's, left there when its folder was deleted.
is_copy() {
  local project where is_started=false part missing='' named='COMPOSE_PROJECT_NAME[[:space:]]*[=:][[:space:]]*'
  if [[ ! -e "${folder}/.vikha-installing" ]] && names_vikha "${folder}/.env"; then return 0; fi
  read_docker
  [[ ! -e "${folder}/.vikha-installing" || -n "${asked}" ]] || asked="$({ echo vikha && sed -n -E \
    "s/^[[:space:]]*(export[[:space:]]+)?${named}[\"']?([a-z0-9_-]+).*/\2/p" "${folder}/.env" 2> /dev/null; } | tail -n 1 || true)"
  while IFS='|' read -r _ project _ where _; do
    if [[ -n "${where}" && "${where}" -ef "${folder}" && "${project}" == "${asked:-${project}}" ]]; then is_started=true; fi
  done <<< "${containers}"
  [[ "${is_started}" == true ]] && { [[ -e "${folder}/.vikha-installing" ]] || names_vikha "${folder}/.env.example"; } || return 1
  for part in .env compose.yaml secrets/db_{,admin_}password; do [[ -s "${folder}/${part}" ]] || missing+=" ${part}"; done
  [[ -z "${missing}" ]] || stop "the copy in ${folder} was started, and it lacks${missing}; nothing was changed" \
    "put it back from where it was moved, then run the same command again" \
    "or leave it and install another beside it: the same command with --folder <another folder> --name <another> --address <another>.local"
  rm -f "${folder}"/.vikha-{installing,bring-back,brought}
  [[ -z "${begun}" ]] || say "the data of ${begun} was not brought into it, for it was started before that" \
    "to bring it back: the same command with --from ${begun} --folder <another folder> --name <another>"
}

# A copy that is there already is only started; what a run before left undone is finished by bring_back.
greet_copy() {
  [[ -f "${folder}/compose.yaml" ]] ||
    stop "the copy in ${folder} has no compose.yaml: it is run from a checkout; start it from there"
  [[ ! -e "${folder}/.vikha-bring-back" ]] || return 0
  [[ -z "${from}" ]] || stop "${folder} is a copy already; nothing was changed" \
    "an old copy is brought into a folder of its own: run the same command with --folder <another folder>"
  say "Vikha is installed in ${folder} already; nothing is installed again"
  [[ "${given}" -eq 0 ]] || say "it keeps its port, address and name: they are lines of ${folder}/.env"
}

# The commands install.sh wrote for an old copy's data, one by one, each forgotten once it is done.
bring_back() {
  local left="${folder}/.vikha-bring-back" command
  while [[ -s "${left}" ]]; do
    command="$(head -n 1 "${left}")"
    if ! (cd "${folder}" && bash -c "${command}"); then
      # The one that takes the key out of the old copy's container, written only when its folder has none.
      [[ "${command}" == "(cd "* ]] || stop "bringing the old copy's data back is not finished, so the new copy is not started" \
        "when what is said above is put right, run the same command again: it goes on from here"
      say "the old copy's key was not found: set the tracker's token again on the page"
    fi
    tail -n +2 "${left}" > "${left}.part"
    mv "${left}.part" "${left}"
  done
  rm -f "${left}"
}

start_copy() {
  say "starting Vikha; the first start downloads it and takes a few minutes"
  (cd "${folder}" && docker compose up -d --wait) || stop "Docker could not start Vikha; its own words are above" \
    "when it is put right, run the same command again: it goes on from here"
}

is_healthy() {
  local answer
  answer="$(curl -fsk --noproxy '*' --max-time 5 "$1/health" 2> /dev/null)" && [[ "${answer}" == *'"status":"ok"'* ]]
}

# The address that answers, into `opens`: the copy's own, a `.local` name OrbStack serves, else this machine's port,
# taken once it alone has answered three times. Any other name may lead to another machine: it is not asked.
find_address() {
  local container own machine answered=0 _
  container="$(cd "${folder}" && docker compose ps -q gantt)"
  own="$(docker inspect --format '{{index .Config.Labels "dev.orbstack.domains"}}' "${container}")"
  machine="$(cd "${folder}" && docker compose port gantt 8080)"
  for _ in {1..30}; do
    opens="https://${own%%,*}"
    if [[ "${opens}" == *.local ]] && is_healthy "${opens}"; then return 0; fi
    opens="http://${machine/#0.0.0.0/127.0.0.1}"
    if is_healthy "${opens}"; then answered=$((answered + 1)); fi
    [[ "${answered}" -lt 3 ]] || return 0
    sleep 1
  done
  stop "Vikha was started and does not answer at ${opens}/health" "its log: cd ${folder} && docker compose logs gantt"
}

# Beside the script, for a browser that keeps its command until it is closed.
open_browser() {
  local opener=xdg-open system
  system="$(uname -s)"
  [[ "${system}" != Darwin ]] || opener=open
  "${opener}" "${opens}" > /dev/null 2>&1 &
}

# However the run ends: an old copy it stopped for nothing is started again, and what was brought back is said. One that
# did not reach its end has failed, also where the bash of macOS (3.2) hands a trap 0 (a failed `source`).
# shellcheck disable=SC2329 # invoked by the EXIT trap below
finish() {
  local code=$? line=1
  [[ "${code}" -ne 0 || "${is_finished}" == true ]] || code=1
  if [[ "${is_to_restart}" == true ]]; then
    say "starting the old copy in ${from} again"
    (cd "${from}" && COMPOSE_PROJECT_NAME="${old_project}" docker compose up -d) ||
      say "it did not start and is stopped; to start it: cd ${from} && docker compose up -d"
  fi >&2
  # Its first line says that the data was brought back: not while a command that loads it is left.
  [[ ! -e "${folder}/.vikha-bring-back" ]] || line=2
  if [[ "${code}" -ne 0 && -f "${folder}/.vikha-brought" ]]; then tail -n "+${line}" "${folder}/.vikha-brought" >&2; fi
  rm -rf "${work}"
  exit "${code}"
}

main() {
  read_options "$@"
  check_tools
  # These, exported in the person's shell, would win over the copy's .env.
  unset COMPOSE_PROJECT_NAME COMPOSE_FILE COMPOSE_PROFILES COMPOSE_ENV_FILES
  unset VIKHA_VERSION VIKHA_PORT VIKHA_DOMAIN VIKHA_FOLDER VIKHA_WORKSPACE_ADDRESSES
  is_to_restart=false is_finished=false
  work="$(mktemp -d "${TMPDIR:-/tmp}/install-vikha.XXXXXX")"
  trap finish EXIT
  check_apart
  if is_copy; then greet_copy; else
    check_place
    fetch_release
    settle_copy
  fi
  bring_back
  start_copy
  find_address
  open_browser
  if [[ -f "${folder}/.vikha-brought" ]]; then cat "${folder}/.vikha-brought" && rm -f "${folder}/.vikha-brought"; fi
  echo "Vikha is running. Open ${opens}"
  is_finished=true
}

main "$@" < /dev/null
