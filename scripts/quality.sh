#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
# Every quality stage of the repository, each run to the end, then one summary. Exit 1 if any stage failed.
# This is the gate: run it before every push. GitHub Actions runs it on Linux only when started by hand
# (.github/workflows/quality.yml), and only a local run records the green tree a commit needs.
#
# No fail-fast on purpose: a chain of `&&` stops at the first red stage and hides every stage after it, so the
# log looks like one problem when there may be five. Each stage's output goes to .quality-reports/<stage>.log; the
# run's report for agents to .quality-reports/report.json (scripts/checks/gate_report.py).
#
#   scripts/quality.sh                  every stage (the documents' stages alone when only documents changed)
#   scripts/quality.sh --full           every stage, whatever changed
#   scripts/quality.sh ruff mypy:scripts  only the named stages
#   scripts/quality.sh --node           only the stages that need Node alone
#   scripts/quality.sh --mutation       also every mutation stage (many minutes)
#   scripts/quality.sh --list           the stage names
# No mutation stage is part of the gate: each runs by its name, or with --mutation. The `*:mutation-changed` ones are
# Stryker on the lines changed since the commit the last green run came to (scripts/checks/mutation_changed.py); a
# mutant that survives there fails them; alone, they let a long run go between two. `mutation:*`: a whole package.
# A run of every stage (no stage named, no --node) that ends all green records the working tree's fingerprint in
# .quality-reports/green (scripts/checks/commit_gate.py); the agent's commit gate (.claude/settings.json) lets a
# `git commit` or `git push` through only for that tree.
# Each duplicate stage first checks that jscpd will read every file its config covers (scripts/checks/
# jscpd_files.py): jscpd drops a file it cannot take without a word, and a clean scan would hide it.
# The semantic duplicate scan runs only where its embedding model is (pnpm exec jscpd --semantic-download, 548 MB).
# `image` builds the production image and runs it against a throwaway PostgreSQL until /health answers (Docker).
# `restore` loads the newest dump of VIKHA_BACKUPS into a throwaway PostgreSQL and counts its tables
# (scripts/checks/restore_check.sh; Docker); it skips, saying why, where no dump folder is set or Docker is down.
# `from-stable`, by its name only, takes a copy of the last Stable to this version (from_stable.sh; Docker, minutes).
# The server's database tests need a PostgreSQL: TEST_DATABASE_URL if set, else the local Supabase stack's
# (`supabase start --workdir apps/gantt`). Without either, server:test fails rather than skip them.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOGS="${ROOT}/.quality-reports"
cd "${ROOT}" || exit 2
. scripts/checks/turn.sh && use_named_node "$@" && take_turn "${ROOT}/scripts/quality.sh" "$@" # the one Node named, one heavy run at a time
# name|folder|command - the folder is relative to the root.
STAGES=(
  "catalog|.|uv run python scripts/checks/catalog.py"
  "unicode|.|uv run python scripts/checks/unicode.py"
  "english|.|uv run python scripts/checks/english.py"
  "known-issues|.|uv run python scripts/checks/known_issues.py"
  "rules|.|uv run python scripts/checks/rules_graph.py"
  "assertions|.|uv run python scripts/checks/assertions.py"
  "size|.|uv run python scripts/checks/size.py"
  "swallowed|.|uv run python scripts/checks/swallowed.py"
  "content|.|uv run python scripts/checks/content_guard.py"
  "dev-env|.|uv run python scripts/checks/dev_env.py"
  "vendor-names|.|uv run python scripts/checks/vendor_names.py"
  "hooks|.|uv run python scripts/checks/hook_map.py"
  "docs-site|.|uv run python scripts/checks/docs_site.py"
  "open-core|.|uv run python scripts/checks/open_core.py"
  "licence-headers|.|uv run python scripts/checks/licence_headers.py"
  "footprint|.|uv run python scripts/checks/footprint.py check"
  "ruff|.|uv run ruff check apps packages scripts && echo \"\$(uv run ruff check --show-files apps packages scripts | wc -l | tr -d ' ') files checked\""
  "format:python|.|uv run ruff format --check apps packages scripts"
  "format:prettier|.|pnpm run format"
  "lint:shell|.|bash scripts/checks/lint_shell.sh"
  "plugin|.|claude plugin validate plugins/vikha-time && pnpm exec tsc -p plugins/vikha-time/tsconfig.json && pnpm --filter vikha-web run lint:plugin"
  "mypy:scripts|.|uv run mypy scripts/checks"
  "dup:code|.|uv run python scripts/checks/jscpd_files.py .jscpd.code.json; files=\$?; pnpm run dup:code && exit \${files}"
  "dup:similar|.|uv run python scripts/checks/jscpd_files.py .jscpd.code.json; files=\$?; pnpm run dup:similar && exit \${files}"
  "dup:tests|.|uv run python scripts/checks/jscpd_files.py .jscpd.tests.json; files=\$?; pnpm run dup:tests && exit \${files}"
  "fallow:dead-code|.|pnpm exec fallow dead-code --fail-on-issues"
  "fallow:dupes|.|pnpm exec fallow dupes --fail-on-issues"
  "fallow:architecture|.|pnpm exec fallow architecture"
  "web:typecheck|apps/gantt/web|pnpm run typecheck"
  "type-coverage|apps/gantt/web|pnpm run type-coverage"
  "web:lint|apps/gantt/web|pnpm run lint"
  "web:depcruise|apps/gantt/web|pnpm run depcruise"
  "web:test|apps/gantt/web|pnpm test"
  "web:build|apps/gantt/web|pnpm run build"
  "domain:typecheck|packages/domain|pnpm run typecheck"
  "domain:type-coverage|packages/domain|pnpm run type-coverage"
  "domain:lint|packages/domain|pnpm run lint"
  "domain:depcruise|packages/domain|pnpm run depcruise"
  "domain:test|packages/domain|pnpm test"
  "server:typecheck|apps/gantt/server|pnpm run typecheck"
  "server:type-coverage|apps/gantt/server|pnpm run type-coverage"
  "server:lint|apps/gantt/server|pnpm run lint"
  "server:depcruise|apps/gantt/server|pnpm run depcruise"
  "server:test|apps/gantt/server|pnpm test"
  "test:scripts|scripts/checks|export COVERAGE_FILE=../../.quality-reports/coverage-scripts; uv run pytest -q -p no:cacheprovider -n auto --ignore=tests/test_traps.py --cov-fail-under=0; spread=\$?; uv run pytest -q -p no:cacheprovider --cov-append tests/test_traps.py; exit \$((spread || \$?))"
  "image|.|bash scripts/checks/image.sh"
  "restore|.|bash scripts/checks/restore_check.sh"
)
# The stages that read text: what a change of documents only can turn red (scripts/checks/docs_run.py).
DOCS=(catalog unicode english known-issues rules assertions size swallowed content dev-env vendor-names hooks
  docs-site open-core licence-headers footprint format:prettier test:scripts)
SEMANTIC="dup:semantic|.|uv run python scripts/checks/jscpd_files.py .jscpd.code.json && uv run python scripts/checks/jscpd_files.py .jscpd.tests.json; files=\$?; pnpm run dup:semantic && exit \${files}"
# Run by name only: before the repository goes public (Docs/Going-public.md; needs VIKHA_PRIVATE_WORDS), and a release.
NAMED=("public-ready|.|uv run python scripts/checks/public_ready.py" "from-stable|.|bash scripts/checks/from_stable.sh")
MUTATION=(
  "web:mutation-changed|apps/gantt/web|uv run python ../../../scripts/checks/mutation_changed.py stryker.config.json stryker.lint.config.json"
  "domain:mutation-changed|packages/domain|uv run python ../../scripts/checks/mutation_changed.py stryker.config.json"
  "server:mutation-changed|apps/gantt/server|uv run python ../../../scripts/checks/mutation_changed.py stryker.config.json"
  "mutation:domain|packages/domain|pnpm run mutation"
  "mutation:server|apps/gantt/server|pnpm run mutation"
  "mutation:web|apps/gantt/web|pnpm run mutation"
)

if [[ -d "${HOME}/.cache/jscpd/models/nomic-ai--CodeRankEmbed" ]]; then STAGES+=("${SEMANTIC}"); fi
selected=() node_only=0 full_wanted=0 mutation_wanted=0
for arg in "$@"; do
  case "${arg}" in
    --node) node_only=1 ;;
    --mutation) mutation_wanted=1; full_wanted=1 ;;
    --full) full_wanted=1 ;;
    --list) for s in "${STAGES[@]}" "${SEMANTIC}" "${MUTATION[@]}" "${NAMED[@]}"; do printf '%s\n' "${s%%|*}"; done; exit 0 ;;
    *) selected+=("${arg}") ;;
  esac
done
# Beside named stages the mutation ones are there to be named; a run of every stage takes them with --mutation only.
if [[ ${mutation_wanted} -eq 1 || ${#selected[@]} -gt 0 ]]; then STAGES+=("${MUTATION[@]}"); fi
if [[ ${#selected[@]} -gt 0 ]]; then STAGES+=("${NAMED[@]}"); fi

wanted() {
  [[ ${#selected[@]} -eq 0 ]] && return 0
  local s
  for s in "${selected[@]}"; do [[ "${s}" == "$1" ]] && return 0; done
  return 1
}

# The server's database tests run on the local Supabase's Postgres (apps/gantt/supabase), when no other is given and
# a stage that runs them is in this run: each test makes a throwaway database of its own there and drops it.
if [[ -z "${TEST_DATABASE_URL:-}" ]] && { wanted "server:test" || wanted "server:mutation-changed" || wanted "mutation:server"; } && command -v supabase >/dev/null; then
  supabase_url=$(supabase status --workdir apps/gantt -o env 2>/dev/null | sed -n 's/^DB_URL="\(.*\)"$/\1/p')
  if [[ -n "${supabase_url}" ]]; then export TEST_DATABASE_URL="${supabase_url}"; fi
fi

mkdir -p "${LOGS}"
# One run per copy: two runs share the logs and the trap tests' probe files, so a second one waits for the first.
lock="${LOGS}/.lock"
if ! mkdir "${lock}" 2> /dev/null; then
  holder=$(cat "${lock}/pid" 2> /dev/null || true)
  if [[ -n "${holder}" ]] && kill -0 "${holder}" 2> /dev/null; then
    printf 'Another run of scripts/quality.sh (pid %s) is checking this copy; waiting for it to end...\n' "${holder}"
    while kill -0 "${holder}" 2> /dev/null; do sleep 2; done
  fi
  rm -rf "${lock}" && mkdir "${lock}"
fi
echo "$$" > "${lock}/pid"
trap 'rm -rf "${lock}"' EXIT
# What the gate trusts after the stages (the start tree, the report, the record) runs on the base Python under .venv,
# with no environment, user site or site packages, so nothing a stage writes can change it. Each stage runs under
# scripts/checks/stage_sandbox.py's Seatbelt profile, which denies writes to the records, git's config and hooks, the gate, the
# checks and that Python (issue #102). Where there is no sandbox-exec (Linux for now), the stages run as they are
# and a full run records nothing.
python=$(realpath "${ROOT}/.venv/bin/python")
trusted() { "${python}" -E -s -S "$@"; }
sandbox=()
if command -v sandbox-exec > /dev/null; then
  prefix=$(trusted -c 'import os, sys; print(os.path.realpath(sys.base_prefix))') \
    && git_dir=$(git rev-parse --path-format=absolute --git-common-dir) \
    && profile=$(trusted scripts/checks/stage_sandbox.py "${ROOT}" "${git_dir}" "${prefix}" "${HOME}") \
    && sandbox=(sandbox-exec -p "${profile}")
fi
# When every file changed since the last full green run is a document (scripts/checks/docs_run.py), only the
# stages that read text run (DOCS), and a green end records the tree as one; --full runs every stage anyway.
documents="" full_run=0 start_tree=""
[[ ${#selected[@]} -eq 0 && ${node_only} -eq 0 && ${full_wanted} -eq 0 ]] && documents=$(trusted scripts/checks/docs_run.py changed)
if [[ -n "${documents}" ]]; then selected=("${DOCS[@]}"); fi
# A recorded run: the tree it checks, taken before the first stage; recorded as green at the end only if unchanged.
[[ (${#selected[@]} -eq 0 || -n "${documents}") && ${node_only} -eq 0 ]] && full_run=1
if [[ ${full_run} -eq 1 ]]; then
  green_file="${LOGS}/green"
  : > "${green_file}"  # a run that does not end green leaves no green tree behind
  start_tree=$(trusted scripts/checks/commit_gate.py tree) || exit 1  # it said why this copy has no fingerprint
fi
# The report (scripts/checks/gate_report.py): a line per stage as it ends, a package's stages grouped, the closing
# line, and .quality-reports/report.json for agents; an agent's terminal shows only what failed.
report() { trusted "${ROOT}/scripts/checks/gate_report.py" "$@"; }
run=()
for stage in "${STAGES[@]}"; do
  IFS='|' read -r name folder command <<< "${stage}"
  wanted "${name}" || continue
  [[ ${node_only} -eq 1 && "${command}" != pnpm* ]] && continue
  run+=("${stage}")
done
report start
# The stages run JOBS at a time (VIKHA_GATE_JOBS, 4 by default), then the ones in ALONE one by one with nothing
# beside them: test:scripts plants probe files in the page's folders that every scan beside it would read, and the
# Docker stages copy the whole checkout. Each stage is a child of this shell, which takes its exit with `wait`: no
# stage can write the verdict of another. The report gets the stages in their order, each once it has ended.
JOBS="${VIKHA_GATE_JOBS:-4}"
ALONE=" test:scripts image restore from-stable "
together=() apart=()
for stage in ${run[@]+"${run[@]}"}; do
  if [[ "${ALONE}" == *" ${stage%%|*} "* ]]; then apart+=("${stage}"); else together+=("${stage}"); fi
done
run=(${together[@]+"${together[@]}"} ${apart[@]+"${apart[@]}"})
launch() {
  IFS='|' read -r name folder command <<< "$1"
  (cd "${ROOT}/${folder}" && CI=true ${sandbox[@]+"${sandbox[@]}"} bash -c "${command}") > "${LOGS}/${name//:/-}.log" 2>&1
}
pids=() starts=() ends=() codes=() next=0
# Note when each started stage ended and take its exit there and then: in a long run its number is given to another
# process, and this shell forgets the exit with it. Then start more until JOBS run.
refill() {
  local live k count=0
  live=" $(jobs -rp | tr '\n' ' ' || true) "
  for ((k = 0; k < next; k++)); do
    if [[ -n "${ends[k]:-}" ]]; then continue; fi
    if [[ "${live}" == *" ${pids[k]} "* ]]; then count=$((count + 1)); else wait "${pids[k]}"; codes[k]=$?; ends[k]=$(date +%s); fi
  done
  while ((next < ${#together[@]} && count < JOBS)); do
    launch "${together[next]}" &
    pids[next]=$! starts[next]=$(date +%s)
    next=$((next + 1)) count=$((count + 1))
  done
}
failed=0 again="" came=$(git rev-parse HEAD 2> /dev/null || true)
for i in "${!run[@]}"; do
  IFS='|' read -r name folder command <<< "${run[${i}]}"
  following="${run[$((i + 1))]:-}"
  log="${LOGS}/${name//:/-}.log"
  if ((i < ${#together[@]})); then
    while refill && [[ -z "${ends[i]:-}" ]]; do sleep 0.5; done
    code=${codes[i]} seconds=$((ends[i] - starts[i]))
  else
    start=$(date +%s)
    launch "${run[${i}]}"
    code=$? seconds=$(($(date +%s) - start))
  fi
  # A mutation stage that stopped between its pieces: no verdict yet, and the run goes on at its next turn (turn.sh).
  if [[ "${code}" == "${HEAVY_TURN_AGAIN:-}" ]]; then again="${code}" && continue; fi
  [[ ${code} -ne 0 ]] && failed=$((failed + 1))
  report stage "${name}" "${code}" "${seconds}" "${following%%|*}" \
    || printf '  ! %s: exit %s; the report failed to show it (log: %s)\n' "${name}" "${code}" "${log}"
  # The commit a green run of the changed lines' mutants came to is kept by the gate itself: no stage can write it.
  [[ "${name}:${code}:${#sandbox[@]}" == *:mutation-changed:0:[1-9]* ]] \
    && trusted scripts/checks/mutation_kept.py "${came}" "${folder}" "${command##*mutation_changed.py }"
done
if [[ -n "${again}" ]]; then printf 'The run is not over: the turn goes to whoever waits, and it goes on at the next one.\n'; exit "${again}"; fi
# The closing gets what this loop counted, so a stage the report lost cannot read as green.
[[ ${#run[@]} -gt 0 ]] && report finish "${#run[@]}" "${failed}"
if [[ ${#selected[@]} -gt 0 && ${#run[@]} -eq 0 ]]; then
  printf 'No stage matches: %s (scripts/quality.sh --list)\n' "${selected[*]}" >&2
  exit 2
fi
if [[ ${failed} -eq 0 && ${full_run} -eq 1 && -n "${start_tree}" ]]; then
  if [[ ${#sandbox[@]} -eq 0 ]]; then
    printf 'Green, but the stages ran with no sandbox (sandbox-exec), so the commit gate records nothing.\n'
  else
    trusted scripts/checks/docs_run.py record "${start_tree}" ${documents:+docs "${documents}"}
  fi
fi
[[ ${failed} -eq 0 ]]
