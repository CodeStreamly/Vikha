#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# The old copy a new one is brought back from (#710, install-vikha.sh --from): its folder, what Docker knows of it, its
# stop, and what is said of its data at the end. Sourced by install-vikha.sh from its release's bundle, never run; whose
# the variables and the functions are, install-checks.sh says.
# shellcheck disable=SC2154 # assigned by install-vikha.sh and install-checks.sh

# The old copy's folder: the one named, or the one a run that was cut off was bringing back.
check_old_folder() {
  from="${from:-${begun}}"
  [[ -n "${from}" ]] || return 0
  [[ -f "${from}/.env" && -d "${from}/secrets" ]] ||
    stop "${from} holds no copy (.env and secrets/); nothing was changed" "name the old copy's folder with --from"
  from="$(cd "${from}" && pwd -P)"
  [[ ! -e "${begun}" || "${begun}" -ef "${from}" ]] ||
    stop "a run that was cut off was bringing ${begun} into ${folder}; nothing was changed" \
      "run the same command with --from ${begun}, or with --folder <another folder>"
}

# A dump of the old copy's own, or a refusal. One an update made is the data as it was before that update: the person says
# whether it is wanted, by giving it a stop dump's name.
check_dump() {
  local before target only
  # shellcheck disable=SC2310 # with none the answer is a refusal
  if [[ -z "${from}" ]] || newest_dump "${from}/backups" > /dev/null 2>&1; then return 0; fi
  # shellcheck disable=SC2310,SC2311 # with none the answer is empty
  before="$(newest_dump "${from}/backups" before 2> /dev/null || true)"
  [[ -n "${before}" ]] ||
    stop "the old copy in ${from} has no dump in backups/, so there is no data to bring back; nothing was changed" \
      "a copy writes one when it is stopped: cd ${from} && docker compose up -d --wait && docker compose stop, then run the same command again"
  only="the old copy in ${from} holds only dumps made before an update, which are not loaded by themselves; nothing was changed"
  [[ "${is_old_running}" == false ]] ||
    stop "${only}" "the newest is ${before##*/}; the copy runs, so its own data is newer, and it has written no dump of it" \
      "why, in its log: cd ${from} && docker compose logs backup"
  target="$(printf '%q' "${before%-before-*}-stop.dump")"
  before="$(printf '%q' "${before}")"
  stop "${only}" "the newest is ${before##*/}, without what was entered after it" \
    "to bring it back: cp ${before} ${target}, then run the same command again"
}

# Whether two paths are one folder, by whatever links or spelling each names it.
is_same() { [[ -n "$1" && ("$1" == "$2" || "$1" -ef "$2") ]]; }

# The old copy among what Docker holds: known by its folder. A project of its name that Docker started from another
# folder is another copy while that folder holds Vikha's .env; without it, it may be the old copy, moved since: the
# person says which.
find_old_copy() {
  local state project where known="${old_project}" advice=() is_moved _
  is_old_running=false other='' is_other_running=false is_moved=false
  [[ -n "${from}" ]] || return 0
  while IFS='|' read -r state project _ where _; do
    # shellcheck disable=SC2310 # the answer is a condition
    if is_same "${where}" "${from}"; then
      old_project="${project}"
      if [[ "${state}" == running ]]; then is_old_running=true; fi
    elif [[ "${project}" == "${known}" ]]; then
      other="${where:-a folder it does not name}"
      # shellcheck disable=SC2310 # the answer is a condition
      names_vikha "${where}/.env" || is_moved=true
      if [[ "${state}" == running ]]; then is_other_running="${is_moved}"; fi
    fi
  done <<< "${containers}"
  [[ "${is_moved}" == false ]] ||
    advice=("if its folder was moved: start it once where it is now (cd ${from} && docker compose up -d), then run the same command again")
  [[ -z "${other}" || ("${is_named}" == true && "${name}" != "${known}") ]] ||
    stop "the old copy in ${from} is the project ${known}, and Docker started that project from ${other}; nothing was changed" \
      ${advice[@]+"${advice[@]}"} "if that is another copy: the same command with --name <another>, such as --name ${known}-2"
}

# What install.sh would refuse the old copy for, and what would keep it from being stopped, both before it is.
check_old_copy() {
  [[ -n "${from}" ]] || return 0
  bash "${work}/bundle/install.sh" "${work}/bundle" --from "${from}" --check ||
    stop "the old copy cannot be brought back as it is; nothing was changed"
  [[ "${is_old_running}" == false || -f "${from}/compose.yaml" ]] ||
    stop "the old copy in ${from} runs, and its folder has no compose.yaml to stop it with; nothing was changed" \
      "stop it first, the way it was started, then run the same command again"
}

# The old copy, when it runs, stopped: it writes its last dump as it stops, and without that one nothing is brought back.
# Its folder and its data in Docker stay as they are.
stop_old_copy() {
  local earlier before written dump away
  [[ "${is_old_running}" == true ]] || return 0
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; check_dump found one
  before="$(newest_dump "${from}/backups")"
  earlier="$(compgen -G "${from}/backups/gantt-*-stop.dump" || true)"
  say "stopping the old copy in ${from}, which writes its last dump; its data stays there"
  # shellcheck disable=SC2034 # read by the EXIT trap of install-vikha.sh
  is_to_restart=true
  (cd "${from}" && COMPOSE_PROJECT_NAME="${old_project}" docker compose stop) ||
    stop "the old copy could not be stopped; no new one was made"
  written="$(compgen -G "${from}/backups/gantt-*-stop.dump" | grep -vxF -e "${earlier}" | tail -n 1 || true)"
  [[ -n "${written}" ]] ||
    stop "the old copy wrote no dump as it stopped, so what was entered after ${before##*/} would be lost; no new copy was made" \
      "why, in its log: cd ${from} && docker compose logs backup"
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; check_dump found one
  dump="$(newest_dump "${from}/backups")"
  away="$(printf '%q %q' "${dump}" "${from}/${dump##*/}")"
  [[ "${dump}" == "${written}" ]] ||
    stop "the old copy wrote ${written##*/} as it stopped, and ${dump##*/} is of a later day or time, so that one would be loaded; no new copy was made" \
      "to keep it out: mv ${away}, then run the same command again"
}

# What the last lines say of an old copy's data: first the dump it is, said once that is loaded, then what is not in it.
tell_brought() {
  local dump day before its
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; check_dump found one
  dump="$(newest_dump "${folder}/backups")"
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  day="$(dump_day "${dump}")"
  say "brought back from ${from}: its dump ${dump##*/}, of ${day}"
  # shellcheck disable=SC2310,SC2311 # with none the answer is empty
  before="$(newest_dump "${folder}/backups" before 2> /dev/null || true)"
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  its="$(dump_day "${before}")"
  [[ -z "${before}" || ! "${its}" > "${day}" ]] ||
    say "a later one, ${before##*/}, of ${its}, made before an update, was not loaded"
  [[ "${is_old_running}" == false ]] ||
    say "the old copy is stopped, its folder and its data kept; to start it again: cd ${from} && docker compose up -d"
  [[ "${is_other_running}" == false ]] ||
    say "the project ${old_project}, started from ${other}, was not stopped: if it is the old copy, what was entered in it after ${day} is not here"
  [[ "${address}" == *.local ]] ||
    say "its address ${address} is no .local name, so it was neither checked nor opened; another is --address <name>.local when a copy is brought back, VIKHA_DOMAIN in ${folder}/.env after it"
}
