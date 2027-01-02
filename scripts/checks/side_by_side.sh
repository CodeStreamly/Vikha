#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# How the stages of scripts/quality.sh share a run: it reads this file, puts its stages in order with in_order, and
# calls refill, which starts them with its own `launch`, until each has ended.
#
# They run JOBS at a time (VIKHA_GATE_JOBS, 4 by default), then the ones in ALONE one by one with nothing beside them:
# test:traps plants probe files in the page's folders that every scan beside it would read, and the Docker stages copy
# the whole checkout. Of the ones that run together those in LONGEST start first, so that none of them goes on by
# itself when the others have ended; the report keeps the order of the gate's list.
JOBS="${VIKHA_GATE_JOBS:-4}"
ALONE=" test:traps image restore from-stable "
LONGEST=" server:test test:scripts server:lint "
together=() apart=() order=()
pids=() starts=() ends=() codes=() next=0

# in_order <stages>: puts the ones that run alone into `apart`, the others into `together`, both as they came, and into
# `order` the places of the latter in the order they start.
in_order() {
  local stage first=() later=()
  for stage in "$@"; do
    if [[ "${ALONE}" == *" ${stage%%|*} "* ]]; then apart+=("${stage}"); continue; fi
    if [[ "${LONGEST}" == *" ${stage%%|*} "* ]]; then first+=("${#together[@]}"); else later+=("${#together[@]}"); fi
    together+=("${stage}")
  done
  order=(${first[@]+"${first[@]}"} ${later[@]+"${later[@]}"})
}

# Note when each started stage ended and take its exit there and then: in a long run its number is given to another
# process, and this shell forgets the exit with it. Then start more until JOBS run.
# shellcheck disable=SC2034 # `codes` and `starts` are read by scripts/quality.sh
refill() {
  local live place count=0
  live=" $(jobs -rp | tr '\n' ' ' || true) "
  for place in ${order[@]+"${order[@]:0:next}"}; do
    if [[ -n "${ends[place]:-}" ]]; then continue; fi
    if [[ "${live}" == *" ${pids[place]} "* ]]; then count=$((count + 1)); continue; fi
    wait "${pids[place]}"
    codes[place]=$? ends[place]=$(date +%s)
  done
  while ((next < ${#order[@]} && count < JOBS)); do
    place=${order[next]}
    launch "${together[place]}" &
    pids[place]=$! starts[place]=$(date +%s)
    next=$((next + 1)) count=$((count + 1))
  done
}
