#!/usr/bin/env bash
# Every quality stage of the repository, each run to the end, then one summary. Exit 1 if any stage failed.
# This is the gate: run it before every push (GitHub Actions checks only the commit messages and makes releases).
#
# No fail-fast on purpose: a chain of `&&` stops at the first red stage and hides every stage after it, so the
# log looks like one problem when there may be five. Each stage's output goes to .quality-reports/<stage>.log.
#
#   scripts/quality.sh                  every stage
#   scripts/quality.sh ruff mypy:gantt    only the named stages
#   scripts/quality.sh --node           only the stages that need Node alone
#   scripts/quality.sh --mutation       also the mutation stages (minutes; before a merge)
#   scripts/quality.sh --list           the stage names
#
# A run of every stage (no stage named, no --node) that ends all green records the working tree's fingerprint in
# .quality-reports/green (scripts/checks/commit_gate.py); the agent's commit gate (.claude/settings.json) lets a
# `git commit` or `git push` through only for that tree.
#
# Each duplicate stage first checks that jscpd will read every file its config covers (scripts/checks/
# jscpd_files.py): jscpd drops a file it cannot take without a word, and a clean scan would hide it.
#
# The semantic duplicate scan needs its embedding model (pnpm exec jscpd --semantic-download, 548 MB, once); it
# runs only where the model is on this machine.
#
# `guards` fails while any guard file differs from the sha256 the owner recorded in .claude/approved-weakenings.json
# (scripts/checks/guard_manifest.py); after reading a guard's change he records it, by hand. `image` builds the
# production image and runs it against a throwaway PostgreSQL until /health answers (scripts/checks/image.sh; Docker).
# `restore` loads the newest dump of VIKHA_BACKUPS into a throwaway PostgreSQL and counts its tables
# (scripts/checks/restore_check.sh; Docker); it skips, saying why, where no dump folder is set or Docker is down.
#
# The server's database tests need a PostgreSQL: TEST_DATABASE_URL if set, else the local Supabase stack's
# (`supabase start --workdir apps/gantt`). Without either, server:test fails rather than skip them.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOGS="${ROOT}/.quality-reports"
cd "${ROOT}" || exit 2

# name|folder|command - the folder is relative to the root.
STAGES=(
  "catalog|.|uv run python scripts/checks/catalog.py"
  "unicode|.|uv run python scripts/checks/unicode.py"
  "english|.|uv run python scripts/checks/english.py"
  "assertions|.|uv run python scripts/checks/assertions.py"
  "size|.|uv run python scripts/checks/size.py"
  "swallowed|.|uv run python scripts/checks/swallowed.py"
  "content|.|uv run python scripts/checks/content_guard.py"
  "guards|.|uv run python scripts/checks/guard_manifest.py"
  "vendor-names|.|uv run python scripts/checks/vendor_names.py"
  "roadmap|.|uv run python scripts/checks/roadmap.py"
  "hooks|.|uv run python scripts/checks/hook_map.py"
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
  "test:scripts|scripts/checks|uv run pytest -q"
  "image|.|bash scripts/checks/image.sh"
  "restore|.|bash scripts/checks/restore_check.sh"
)
SEMANTIC="dup:semantic|.|uv run python scripts/checks/jscpd_files.py .jscpd.code.json && uv run python scripts/checks/jscpd_files.py .jscpd.tests.json; files=\$?; pnpm run dup:semantic && exit \${files}"
# Before the repository goes public (Docs/Going-public.md); needs VIKHA_PRIVATE_WORDS. Run by name only.
PUBLIC="public-ready|.|uv run python scripts/checks/public_ready.py"
MUTATION=(
  "mutation:domain|packages/domain|pnpm run mutation"
  "mutation:server|apps/gantt/server|pnpm run mutation"
  "mutation:web|apps/gantt/web|pnpm run mutation"
)

if [[ -d "${HOME}/.cache/jscpd/models/nomic-ai--CodeRankEmbed" ]]; then STAGES+=("${SEMANTIC}"); fi

selected=()
node_only=0
for arg in "$@"; do
  case "${arg}" in
    --node) node_only=1 ;;
    --mutation) STAGES+=("${MUTATION[@]}") ;;
    --list) for s in "${STAGES[@]}" "${SEMANTIC}" "${MUTATION[@]}" "${PUBLIC}"; do printf '%s\n' "${s%%|*}"; done; exit 0 ;;
    public-ready) STAGES+=("${PUBLIC}"); selected+=("${arg}") ;;
    *) selected+=("${arg}") ;;
  esac
done

wanted() {
  [[ ${#selected[@]} -eq 0 ]] && return 0
  local s
  for s in "${selected[@]}"; do [[ "${s}" == "$1" ]] && return 0; done
  return 1
}

# The server's database tests run on the local Supabase's Postgres (apps/gantt/supabase), when no other is given and
# server:test is in this run: each test makes a throwaway database of its own there and drops it.
if [[ -z "${TEST_DATABASE_URL:-}" ]] && wanted "server:test" && command -v supabase >/dev/null; then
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
# Green and red on a terminal, plain text in a log.
green='' red='' reset=''
if [[ -t 1 ]]; then green=$'\e[32m' red=$'\e[31m' reset=$'\e[0m'; fi
# A full run: the tree it checks, taken before the first stage; recorded as green at the end only if unchanged.
full_run=0
[[ ${#selected[@]} -eq 0 && ${node_only} -eq 0 ]] && full_run=1
start_tree=""
if [[ ${full_run} -eq 1 ]]; then
  green_file="${LOGS}/green"
  : > "${green_file}"  # a run that does not end green leaves no green tree behind
  start_tree=$(uv run --quiet python scripts/checks/commit_gate.py tree) || start_tree=""
fi
# What a stage's log says, read by scripts/checks/stage_report.py: its count, or its first error lines.
report() { "${ROOT}/.venv/bin/python" "${ROOT}/scripts/checks/stage_report.py" "$@" 2> /dev/null || true; }
names=() results=() seconds=() summaries=()
for stage in "${STAGES[@]}"; do
  IFS='|' read -r name folder command <<< "${stage}"
  wanted "${name}" || continue
  [[ ${node_only} -eq 1 && "${command}" != pnpm* ]] && continue
  log="${LOGS}/${name//:/-}.log"
  start=$(date +%s)
  (cd "${ROOT}/${folder}" && CI=true bash -c "${command}") > "${log}" 2>&1
  code=$?
  took=$(( $(date +%s) - start ))
  summary=$(report summary "${log}")
  if [[ ${code} -eq 0 ]]; then
    printf '  %s✔%s %-22s %4ss  %s\n' "${green}" "${reset}" "${name}" "${took}" "${summary:+(${summary})}"
  else
    printf '  %s✘ %-22s %4ss  exit %s%s  %s\n' "${red}" "${name}" "${took}" "${code}" "${reset}" "${summary:+(${summary})}"
    report excerpt "${log}" 3 | sed 's/^/      → /'
    printf '      log: %s\n' "${log#"${ROOT}"/}"
  fi
  names+=("${name}") results+=("${code}") seconds+=("${took}") summaries+=("${summary}")
done

failed=0
for i in "${!names[@]}"; do
  [[ ${results[${i}]} -eq 0 ]] && continue
  failed=$((failed + 1))
  log="${LOGS}/${names[${i}]//:/-}.log"
  printf '\n%s── %s ──%s\n' "${red}" "${names[${i}]}" "${reset}"
  report excerpt "${log}" 25 | sed 's/^/    /'
  printf '  Full log: %s\n' "${log#"${ROOT}"/}"
done
printf '\n==================== QUALITY SUMMARY ====================\n'
for i in "${!names[@]}"; do
  color="${green}" mark='✔' verdict='PASS'
  [[ ${results[${i}]} -ne 0 ]] && color="${red}" mark='✘' verdict="FAIL exit ${results[${i}]}"
  printf '  %s%s %s: %s%s  %ss  %s\n' "${color}" "${mark}" "${names[${i}]}" "${verdict}" "${reset}" \
    "${seconds[${i}]}" "${summaries[${i}]:+(${summaries[${i}]})}"
done
printf '\n%s stages, %s failed\n' "${#names[@]}" "${failed}"
if [[ ${failed} -gt 0 ]]; then
  printf '%sOne or more stages FAILED: the run went on past each one, so every red above is real.%s\n' "${red}" "${reset}"
  printf 'Full logs: .quality-reports/<stage>.log\n'
elif [[ ${#names[@]} -gt 0 ]]; then
  printf '%sEvery stage is green.%s\n' "${green}" "${reset}"
fi
if [[ ${#selected[@]} -gt 0 && ${#names[@]} -eq 0 ]]; then
  printf 'No stage matches: %s (scripts/quality.sh --list)\n' "${selected[*]}" >&2
  exit 2
fi
if [[ ${failed} -eq 0 && ${full_run} -eq 1 && -n "${start_tree}" ]]; then
  uv run --quiet python scripts/checks/commit_gate.py record "${start_tree}" \
    && printf 'Green: the commit gate (.claude/settings.json) now lets this tree be committed and pushed.\n'
fi
[[ ${failed} -eq 0 ]]
