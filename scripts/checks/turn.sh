#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# How a run of scripts/quality.sh shares this machine: it reads this file and calls take_turn.
#
# One heavy run at a time, whoever starts it and in whichever copy or project: beside another one the server's first
# mutation run took 40 minutes for 11 of work, close to its limit. The turn is a lock of the system on one file, so it
# is free again the moment its holder ends, however it ends, and those who wait go in the order they came (lockf(1)
# promises it with -k). Any other command takes its turn in the same queue:
#   lockf -k /tmp/claude/heavy.turn <command>      (macOS; `flock` instead of `lockf -k` on Linux)
# The file lies where a sandboxed command of Claude Code may write; VIKHA_TURN names another.
HEAVY=" server:test server:mutation-changed web:mutation-changed domain:mutation-changed mutation:domain
 mutation:server mutation:web test:scripts image restore "

# Whether these arguments of scripts/quality.sh run a heavy stage: no stage named means every one.
is_heavy() {
  local arg named=0
  for arg in "$@"; do
    if [[ "${arg}" == --list ]]; then return 1; fi
    if [[ "${HEAVY}" == *[[:space:]]"${arg}"[[:space:]]* ]]; then return 0; fi
    if [[ "${arg}" != --* ]]; then named=1; fi
  done
  [[ ${named} -eq 0 ]]
}

# Whether somebody touched the keyboard or the mouse in the last ten minutes; macOS counts it in nanoseconds.
is_somebody_here() {
  local idle
  idle=$(ioreg -r -d 1 -c IOHIDSystem -k HIDIdleTime 2> /dev/null || true)
  idle="${idle##*\"HIDIdleTime\" = }"
  idle="${idle%%[!0-9]*}"
  [[ -n "${idle}" ]] && ((idle < 600000000000))
}

# Whether nobody has the turn at this moment.
is_free() {
  if command -v lockf > /dev/null; then lockf -s -k -t 0 "$1" true; else flock -n "$1" true; fi
}

# Says whose turn it is, for those who wait, and takes fewer stages at a time while somebody works here.
begin_turn() {
  local since
  since=$(date +%H:%M)
  printf '%s since %s\n' "$2" "${since}" > "$1"
  if [[ -z "${VIKHA_GATE_JOBS:-}" ]] && is_somebody_here; then export VIKHA_GATE_JOBS=2; fi
}

# take_turn <script> <its arguments>: starts the script once more, behind the programs of whoever works here and, when
# it is heavy, once no other heavy run goes. The second start comes back from here and goes on.
take_turn() {
  local file="${VIKHA_TURN:-/tmp/claude/heavy.turn}" script="$1" polite=(nice -n 10) queue=() holder
  shift
  if [[ "${VIKHA_TURN_TAKEN:-}" == now ]]; then begin_turn "${file}" "${script}"; fi
  if [[ -n "${VIKHA_TURN_TAKEN:-}" ]]; then export VIKHA_TURN_TAKEN=before && return 0; fi
  export VIKHA_TURN_TAKEN=before
  if command -v taskpolicy > /dev/null; then polite=(taskpolicy -c utility); fi
  if is_heavy "$@"; then
    if { mkdir -p "${file%/*}" && : >> "${file}"; } 2> /dev/null; then
      export VIKHA_TURN_TAKEN=now
      if command -v lockf > /dev/null; then queue=(lockf -k "${file}"); else queue=(flock "${file}"); fi
      holder=$(< "${file}")
      is_free "${file}" || printf 'Another heavy run goes on this machine (%s); waiting for its end...\n' "${holder}"
    else
      printf 'No turn is taken: %s cannot be written.\n' "${file}"
    fi
  fi
  exec "${polite[@]}" ${queue[@]+"${queue[@]}"} bash "${script}" "$@"
}
