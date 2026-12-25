#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# What a new copy may take on this machine (#710): the name Docker keeps its data under, its address and its port; then
# its folder, made ready. The old copy it is brought back from is install-from.sh's; every refusal that can be known
# first comes before that one is stopped. Sourced by install-vikha.sh from its release's bundle, never run: `say`, `stop`, `work`,
# `folder`, `containers`, `volumes` and the options' variables are that script's, `env_value` and the dumps' readers
# are backups.sh's.
# shellcheck disable=SC2154 # assigned by install-vikha.sh

settle_copy() {
  check_old_folder
  choose_settings
  find_old_copy
  check_dump
  check_free
  check_old_copy
  check_port
  stop_old_copy
  choose_port
  prepare_folder
}

# What no option names: an old copy's own setting, else the default.
choose_settings() {
  local env="${from}/.env"
  is_named=true
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  {
    default_port="$(env_value VIKHA_PORT "${env}")"
    old_project="$(env_value COMPOSE_PROJECT_NAME "${env}")"
    [[ -n "${address}" ]] || address="$(env_value VIKHA_DOMAIN "${env}")"
  }
  default_port="${default_port:-63300}" address="${address:-vikha.local}" old_project="${old_project:-vikha}"
  [[ -n "${name}" ]] || { is_named=false && name="${old_project}"; }
}

# Who holds a compose project's name, into `holder`; fails when nobody does. Any volume of the bundle's compose.yaml
# under the name is data the new copy would take over.
is_name_taken() {
  local project where volume _
  while IFS='|' read -r _ project _ where _; do
    if [[ "${project}" == "$1" ]]; then holder="${where:-the project ${project} in Docker}" && return 0; fi
  done <<< "${containers}"
  while read -r volume; do
    holder="data left in Docker (the volume $1_${volume})"
    if grep -qxF "$1_${volume}" <<< "${volumes}"; then return 0; fi
  done < <(sed -n -E '/^volumes:/,/^[a-z]+:$/s/^  ([a-z]+):.*/\1/p' "${work}/bundle/compose.yaml" || true)
  return 1
}

# Who answers at the copy's address, into `holder`, the old copy being brought back left out; fails when nobody does.
is_address_taken() {
  local project domains where domain container each
  while IFS='|' read -r _ project domains where container; do
    # shellcheck disable=SC2310 # the answer is a condition
    if [[ -n "${from}" ]] && is_same "${where}" "${from}"; then continue; fi
    IFS=, read -r -a each <<< "${domains}"
    for domain in ${each[@]+"${each[@]}"}; do
      # shellcheck disable=SC2053 # a pattern on purpose: *.vikha.local is every name under it
      if [[ "${address}" == ${domain} ]]; then
        holder="${where:-${project:+the project ${project} in Docker}}"
        holder="${holder:-the container ${container}}" && return 0
      fi
    done
  done <<< "${containers}"
  return 1
}

# Stops, both said at once, when the name or the address is somebody else's. A name held by the very copy that is
# brought back is no question: the new copy takes the next one, and the old one's data stays.
check_free() {
  local problems=() number=2 before="${name}"
  # shellcheck disable=SC2310 # the answer is a condition
  if is_name_taken "${name}"; then
    # shellcheck disable=SC2310 # the answer is a condition
    if [[ "${is_named}" == false && -n "${from}" ]] && is_same "${holder}" "${from}"; then
      # shellcheck disable=SC2310 # the answer is a condition
      while is_name_taken "${before}-${number}"; do number=$((number + 1)); done
      name="${before}-${number}"
    else
      problems+=("the name ${name}, which Docker keeps a copy's data under, already belongs to ${holder}")
      problems+=("to install a copy beside it: the same command with --name <another>, such as --name ${name}-2")
      # shellcheck disable=SC2310 # the answer is a condition
      if names_vikha "${holder}/.env"; then
        problems+=("to open that copy instead: the same command with --folder ${holder} alone")
      elif [[ "${holder}" == /* && ! -d "${holder}" ]]; then
        problems+=("that folder is gone; what to do with the data it left: ${GUIDE}#remove-a-copy")
      fi
    fi
  fi
  # shellcheck disable=SC2310 # the answer is a condition
  if is_address_taken; then
    problems+=("the address ${address} already belongs to ${holder}")
    problems+=("to give this copy its own: the same command with --address <another>.local, such as vikha-2.local")
  fi
  [[ ${#problems[@]} -eq 0 ]] || stop "nothing was changed:" "${problems[@]}"
}

# Only a refused connection means that nothing listens there.
is_port_free() {
  local code=0
  curl -s --noproxy '*' --max-time 2 -o /dev/null "http://127.0.0.1:$1/" || code=$?
  [[ "${code}" -eq 7 ]]
}

# A port the person named, before anything is stopped: only the old copy's own may be in use, until it stops.
check_port() {
  if [[ -z "${port}" || ("${is_old_running}" == true && "${port}" == "${default_port}") ]]; then return 0; fi
  # shellcheck disable=SC2310 # the answer is a condition
  is_port_free "${port}" || stop "port ${port} is in use; name another with --port"
}

choose_port() {
  if [[ -n "${port}" ]]; then
    # shellcheck disable=SC2310 # the answer is a condition
    is_port_free "${port}" || stop "port ${port} is in use; name another with --port"
    return
  fi
  port="${default_port}"
  # shellcheck disable=SC2310 # the answer is a condition
  until is_port_free "${port}"; do
    port=$((port + 1))
    [[ "${port}" -le 65535 ]] || stop "no free port was found from ${default_port} on; name one with --port"
  done
  [[ "${port}" == "${default_port}" ]] || say "port ${default_port} is in use; this copy takes ${port}"
}

# One setting of the copy's .env, in place of the line that names it, or added on a line of its own.
write_setting() {
  local env="${folder}/.env" last
  if grep -q -E "${ENV_KEY}$1${ENV_IS}" "${env}"; then
    LC_ALL=C sed -E "s/${ENV_KEY}$1${ENV_IS}.*/$1=$2/" "${env}" > "${work}/env"
    cat "${work}/env" > "${env}"
  else
    last="$(tail -c 1 "${env}")"
    [[ -z "${last}" ]] || echo >> "${env}"
    printf '%s=%s\n' "$1" "$2" >> "${env}"
  fi
}

# What stands where a new copy's settings and secrets go is somebody's: moved aside under the moment, never replaced.
keep_aside() {
  local part kept moment project
  moment="$(date +%Y-%m-%d-%H%M%S)"
  for part in .env secrets; do
    [[ -s "${folder}/${part}" ]] || continue
    kept="${folder}/${part}.${moment}"
    while [[ -e "${kept}" ]]; do kept+="-1"; done
    say "${folder}/${part} was there already: it is kept as ${kept}"
    if [[ "${part}" == .env ]]; then
      # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
      project="$(env_value COMPOSE_PROJECT_NAME "${folder}/.env")"
      project="${project:-vikha}"
      # Never the new copy's own: check_free leaves no name whose volume is there.
      if grep -qxF "${project}_db" <<< "${volumes}"; then
        say "its project is ${project}: the volume ${project}_db still holds that data in Docker"
      fi
    fi
    mv "${folder}/${part}" "${kept}"
  done
}

# The copy's folder, made ready. A run cut off here is carried to the next one by three files: `.vikha-installing` until
# the settings are written, holding the old copy's folder and the name asked, each on its line; `.vikha-bring-back`, the
# commands still to load its data; `.vikha-brought`, what is said of that data at the end.
prepare_folder() {
  local old=() held
  [[ -z "${from}" ]] || old=(--from "${from}" --commands "${folder}/.vikha-bring-back")
  mkdir -p "${folder}"
  printf '%s\n' "${from}" "${name}" > "${folder}/.vikha-installing"
  keep_aside
  rm -f "${folder}/.env" "${folder}/.vikha-bring-back" "${folder}/.vikha-brought"
  cp -R "${work}/bundle/." "${folder}/"
  if ! bash "${folder}/install.sh" "${folder}" ${old[@]+"${old[@]}"} > "${work}/said" 2>&1; then
    cat "${work}/said" >&2
    stop "the folder ${folder} could not be made ready; nothing was started"
  fi
  # shellcheck disable=SC2311 # macOS bash 3.2 has no inherit_errexit; the function cannot fail
  held="$(env_value COMPOSE_PROJECT_NAME "${folder}/.env")"
  [[ "${name}" == "${held:-vikha}" ]] || write_setting COMPOSE_PROJECT_NAME "${name}"
  write_setting VIKHA_DOMAIN "${address}"
  write_setting VIKHA_PORT "${port}"
  [[ -z "${from}" ]] || tell_brought > "${folder}/.vikha-brought"
  # shellcheck disable=SC2034 # install-vikha.sh reads it as it ends
  is_to_restart=false
  rm -f "${folder}/.vikha-installing"
}
