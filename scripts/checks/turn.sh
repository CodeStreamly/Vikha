#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# How a run of scripts/quality.sh starts: it reads this file, calls use_named_node, then take_turn, which shares this
# machine between the runs.
#
# Every check of this machine stands in one queue, whoever starts it and in whichever copy or project: beside another
# one the server's first mutation run took 40 minutes for 11 of work. A run with a heavy stage is a long one there: it
# takes a ticket of the queue's program, the turns.py beside this file, and the long ones go one at a time, in the order
# they came; a run of every stage, the last check before a change goes out, goes before those that have not waited an
# hour yet. Any other command takes its place in the same queue, a check of a few minutes as a short one, which goes
# beside a long one; everybody may ask who runs and who waits:
#   python3 -I scripts/checks/turns.py [--short] -- <command>
#   python3 -I scripts/checks/turns.py --list
# Where the program cannot run, the turn is the lock on the queue's file alone, which the program takes too: `lockf -k`,
# or `flock` on Linux. The system frees both the moment their holder ends, however it ends.
# The file lies where a sandboxed command of Claude Code may write; VIKHA_TURN names another.
HEAVY=" server:test server:mutation-changed web:mutation-changed domain:mutation-changed mutation:domain
 mutation:server mutation:web test:scripts test:traps image restore from-stable "

# node_says <a node>: its release, its OpenSSL, whether that is the machine's own, and its place; nothing when it does
# not answer.
node_says() {
  "$1" -p '[process.versions.node, process.versions.openssl, process.config.variables.node_shared_openssl,
    process.execPath].join(" ")' 2> /dev/null || true
}

# is_named_build <release> <what a build says>: whether it is the official build of that release. That one carries the
# OpenSSL of its own release; one built on the machine's, as Homebrew's is, signs and refuses other things than the
# image does though its release is the same.
is_named_build() {
  local found is_shared
  read -r found _ is_shared _ <<< "$2"
  [[ "${found}" == "$1" && "${is_shared}" == false ]]
}

# use_named_node <the run's arguments>: lets a run of stages go on the official build of the release .node-version names
# alone, which GitHub's runs and the image take too (scripts/checks/node_release.py): the first `node` of the path, else
# the one nvm keeps, put first on the path of the whole run, for a session started before it was installed. Where
# neither is that build, the run ends in a sentence.
use_named_node() {
  local wanted said kept found openssl is_shared place told="No node of the path answers"
  if [[ " $* " == *" --list "* ]]; then return 0; fi
  wanted=$(< .node-version)
  said=$(node_says node)
  if is_named_build "${wanted}" "${said}"; then return 0; fi
  read -r found openssl is_shared place <<< "${said}"
  if [[ -n "${found}" ]]; then told="The first node of the path is ${found}"; fi
  if [[ "${is_shared}" == true ]]; then told+=" built on this machine's own OpenSSL ${openssl}"; fi
  if [[ -n "${found}" ]]; then told+=" (${place})"; fi
  kept="${NVM_DIR:-${HOME}/.nvm}/versions/node/v${wanted}/bin"
  said=$(node_says "${kept}/node")
  if is_named_build "${wanted}" "${said}"; then
    export PATH="${kept}:${PATH}"
    printf '%s: this run takes Node %s from %s.\n' "${told}" "${wanted}" "${kept}"
    return 0
  fi
  printf '%s, but the gate runs on the official build of Node %s (.node-version) alone: get it with "nvm install %s", or from %s and put it first on the path, then start again.\n' \
    "${told}" "${wanted}" "${wanted}" "https://nodejs.org/dist/v${wanted}/" >&2
  exit 2
}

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

# queue_file <file> [text]: puts the text into the queue's file, or with none prints what it says, one short line of
# plain letters. Any program of this machine may write in that folder, so the file is opened only as a plain one of
# whoever runs this, with no other name: a link there leads nowhere. Else it prints what is wrong, and fails.
queue_file() {
  perl -MErrno -MFcntl=:DEFAULT,:mode -e '
    my ($path, $text) = @ARGV;
    my $foreign = "is not a file of its own";
    my $is_open = sysopen(my $file, $path, O_RDWR | O_CREAT | O_NOFOLLOW, 0644);
    if (!$is_open) { print $!{ELOOP} ? $foreign : "cannot be written"; exit 1; }
    my ($mode, $names, $owner) = (stat $file)[2, 3, 4];
    if (!S_ISREG($mode) || $names != 1 || $owner != $>) { print $foreign; exit 1; }
    if (defined $text) { truncate $file, 0; print $file "$text\n"; exit 0; }
    sysread $file, my $said, 600;
    $said =~ s/\n.*//s;
    $said =~ s/[^ -~]//g;
    print $said;
  ' "$@"
}

# What the list calls a run with these arguments: the stages asked for, or the full check.
name_of() {
  local arg stages="" options=""
  for arg in "$@"; do
    case "${arg}" in
      --full) ;;
      --*) options+=" ${arg}" ;;
      *) stages+=" ${arg}" ;;
    esac
  done
  if [[ -n "${stages}" ]]; then printf '%s' "${stages# }"; else printf 'full check%s' "${options}"; fi
}

# minutes_of <name>: about how long the run called so takes, by the last run of this copy when it had every stage of it
# (a full one: every stage that only a full run has). The stages go four at a time, the last three alone. A mutation
# stage tells nothing: it goes by parts, or its time is another with each change.
minutes_of() {
  if [[ "$1" == *mutation* || ! -r .quality-reports/run.tsv ]]; then return 0; fi
  awk -F '\t' -v name="$1" -v jobs="${VIKHA_GATE_JOBS:-4}" '
    BEGIN {
      is_full = name == "full check"
      needed = split(is_full ? "server:test test:scripts image restore" : name, names, " ")
      for (i in names) asked[names[i]] = 1
    }
    $1 in asked { had++ }
    !is_full && !($1 in asked) { next }
    $1 ~ /^(test:traps|image|restore)$/ { apart += $3; next }
    { beside += $3 / jobs; if ($3 > longest) longest = $3 }
    END { if (had == needed) print int((apart + (beside > longest ? beside : longest)) / 60 + 0.5) }
  ' .quality-reports/run.tsv
}

# Whether a run of these stages goes by parts and can let its turn go between them: the changed lines' mutants alone.
is_by_parts() {
  local arg
  for arg in "$@"; do if [[ "${arg}" != *:mutation-changed ]]; then return 1; fi; done
  [[ $# -gt 0 ]]
}

# Whether a run of these stages is one whole set of tests and nothing else: it takes fewer places than a full check.
is_one_set() {
  [[ $# -eq 1 && ("$1" == server:test || "$1" == test:scripts) ]]
}

# The Python that can run the queue's program: this repository's, else the machine's. Fails where there is none.
queue_python() {
  local python
  for python in "${BASH_SOURCE[0]%/*}/../../.venv/bin/python" python3; do
    if [[ -r "${BASH_SOURCE[0]%/*}/turns.py" ]] && command -v "${python}"; then return 0; fi
  done
  return 1
}

# Fewer stages at a time while somebody works here.
make_room() {
  if [[ -z "${VIKHA_GATE_JOBS:-}" ]] && is_somebody_here; then export VIKHA_GATE_JOBS=2; fi
}

# The turn by the file alone has come: says whose it is, for those who wait, and for what runs inside that it is taken.
begin_turn() {
  local since
  since=$(date +%H:%M)
  queue_file "$1" "$2 since ${since}" || printf ': nobody is told whose turn it is.\n'
  export HEAVY_TURN_HELD=1
}

# Puts into `queue` the command that waits for the turn of this file by the lock on it, and says who has it.
wait_by_the_file() {
  local file="$1" holder
  printf "No ticket is taken: the queue's program (turns.py) cannot run here. This run waits by the file alone.\n"
  mkdir -p "${file%/*}" 2> /dev/null || true
  if ! holder=$(queue_file "${file}"); then
    printf 'No turn is taken: %s %s.\n' "${file}" "${holder}"
    return 0
  fi
  export VIKHA_TURN_TAKEN=now
  if command -v lockf > /dev/null; then queue=(lockf -k "${file}"); else queue=(flock "${file}"); fi
  is_free "${file}" || printf 'Another heavy run goes on this machine (%s); waiting for its end...\n' "${holder}"
}

# take_turn <script> <its arguments>: starts the script once more, when it is heavy at its turn. The second start comes
# back from here and goes on. A run by parts that ends with 75 has more to do: the program starts it again at its next
# turn. A light lane of before, a queue for short runs, is no way past. A run has the speed of any other program: what
# is left to whoever works here is the cores the queue keeps free, never a lower priority: that doubles a run.
take_turn() {
  local file="${VIKHA_TURN:-${HEAVY_TURN:-/tmp/claude/heavy.turn}}" script="$1" queue=()
  local python name minutes
  shift
  if [[ "${file}" == */light-[ab].turn ]]; then file="${file%/*}/heavy.turn"; fi
  if [[ "${VIKHA_TURN_TAKEN:-}" == now ]]; then begin_turn "${file}" "${script}"; fi
  if [[ "${VIKHA_TURN_TAKEN:-}" == [nt]* ]]; then make_room; fi
  if [[ -n "${VIKHA_TURN_TAKEN:-}" ]]; then export VIKHA_TURN_TAKEN=before && return 0; fi
  export VIKHA_TURN_TAKEN=before
  # Each of these stages takes all the places of a long run (stryker_run.py), so they go one after another.
  if is_by_parts "$@"; then export VIKHA_GATE_JOBS="${VIKHA_GATE_JOBS:-1}"; fi
  # A set of tests starts no more workers than the places it has when it goes alone: of itself each would take every
  # core. Stryker counts its own, and these names would reach the runners it starts.
  if [[ " $*" != *mutation* ]]; then
    export VITEST_MAX_WORKERS="${VITEST_MAX_WORKERS:-5}" PYTEST_XDIST_AUTO_NUM_WORKERS="${PYTEST_XDIST_AUTO_NUM_WORKERS:-5}"
    export VIKHA_TEST_WORKERS="${VIKHA_TEST_WORKERS:-5}"
  fi
  if is_heavy "$@"; then
    if [[ -n "${HEAVY_TURN_HELD:-}" ]]; then
      make_room
    elif python=$(queue_python); then
      name=$(name_of "$@")
      minutes=$(minutes_of "${name}")
      export VIKHA_TURN_TAKEN=ticket HEAVY_TURN="${file}"
      queue=("${python}" -I -S "${BASH_SOURCE[0]%/*}/turns.py" --what "${name}" ${minutes:+--minutes "${minutes}"})
      if is_by_parts "$@"; then queue+=(--again 75); fi
      if is_one_set "$@"; then queue+=(--places 5); fi
      if [[ "${name}" == "full check" ]]; then queue+=(--first); fi
      queue+=(--)
    else
      wait_by_the_file "${file}"
    fi
  fi
  exec ${queue[@]+"${queue[@]}"} bash "${script}" "$@"
}
