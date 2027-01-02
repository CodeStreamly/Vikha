# Quality gates

How quality is held in this repository: what is checked, how the gate is run, the commit gate, the reviewed duplicate
pairs, what runs on GitHub and the hooks. Contributors start with `CONTRIBUTING.md`; agents with `AGENTS.md`.

## What is held

Quality is held by checks that run, never by a list kept by hand. What a check refuses, and every number it holds, is
said once, where it is held: a check of ours in its docstring or header (`scripts/checks/`), a tool in its
configuration, the rule in `.claude/rules/`. `bash scripts/quality.sh --list` names the stages, and the command behind
a name is its line in `scripts/quality.sh`. A check that does not exist yet is a card (label `guard`),
never a line here.

- **Tests.** Every package's tests run in tiers and in a random order, above a coverage floor for each file; the lines
  a change touches are mutated in a run of their own, and a test that asserts nothing or cannot fail is refused
  (`.claude/rules/architecture/tests.md`, `.claude/rules/tests/`).
- **Types.** The compilers run strict, with no `any` and no ignore comment, in the TypeScript and in the checks'
  Python (`.claude/rules/types/`).
- **Lint, format, comments and names.** ESLint, Ruff and shellcheck with their strict sets, one formatter for each
  language, TSDoc as the only comment (`.claude/rules/code-documentation/`,
  `.claude/rules/naming/what-holds-each-line.md`, `.claude/rules/architecture/plugin-and-scripts.md`).
- **Architecture.** The layers point inward, with no cycle, no dead code, no copied code and small files and functions
  (`.claude/rules/architecture/`, `scripts/checks/size.py`).
- **Errors.** None is dropped, and a telemetry vendor is named only in its adapter (`.claude/rules/errors.md`).
- **The repository.** One catalog of versions, English only, no hidden characters, every known issue an open card, the
  rules as a graph of small files, the hooks' table, the docs site, the licence lines, the open core without `ee/`,
  development on invented data, how light a copy is: each is a check in `scripts/checks/` named for it.
- **What ships.** The production image starts and answers, and the newest backup restores, both in Docker
  (`scripts/checks/image.sh`, `scripts/checks/restore_check.sh`). Before a release is merged, a copy of the last Stable
  goes to it and loses no record (`scripts/checks/from_stable.sh`): on GitHub, and here by name,
  `bash scripts/quality.sh from-stable`; it takes minutes, so it is no part of the everyday gate.
- **The gates themselves.** `scripts/checks/tests/test_traps.py` and `test_traps_python.py` run the real gates on code
  that breaks a rule and fail when one lets it through.

## Running the gate

One command runs every stage to the end, locally, before every push: `bash scripts/quality.sh` (`pnpm run quality`;
each stage's log in `.quality-reports/`); any finding fails it. One stage alone: `bash scripts/quality.sh <name> ...`;
a red stage prints its own command as `rerun:`. Every stage reports `(<found> · <checked>)`
(`scripts/checks/stage_counts.py`), a package's
stages as one group with `k/n green · slowest`, a failed stage with its first findings, its log and its `rerun:`
command; the run writes `.quality-reports/report.json` (stages passed and failed, and per failed stage its counts,
log, rerun and findings as `path`, `line`, `col`, `rule`, `message`). An agent's terminal (`AI_AGENT`, `CLAUDECODE`
and the other variables std-env reads; `VIKHA_REPORT=full` overrides) shows only what failed
(`scripts/checks/gate_report.py`). The Gantt's database tests use `TEST_DATABASE_URL`, else the local Supabase's Postgres
(`supabase start --workdir apps/gantt`), each test in a throwaway database of its own there.

**One Node.** The gate runs only on the official build of the release `.node-version` names, the one the image is built
from: a build on another OpenSSL, as Homebrew's is, fails tests the image passes. Where another is first on the path it
takes the one nvm keeps, for the whole run, and says so; with none there it stops and says how to get it
(`scripts/checks/turn.sh`). The stage `catalog` holds the image and GitHub's runs to the same file, and the release
command stops while a newer one of its line mends security (`scripts/checks/node_release.py`).

**One queue for every check.** All checks of this machine, from any copy or project, stand in one queue that leaves a
third of its cores free. A long run (the gate with a heavy stage, a whole set of tests, a browser) goes one at a time,
in the order they came: `python3 -I scripts/checks/turns.py -- <command>`. The last check before something goes out
(`--first`; the gate takes a run of every stage for one) goes before those that have waited less than an hour. A short one (a few test files, a type check,
a linter) is asked for with `--short` and goes beside it: as many at once as there is room for, one at least. One that
takes longer than a short run may is ended and has to be asked for as a long one. `--list` tells who runs and who waits,
since when and with what share; a place is free the moment its holder ends, also when it is killed. The numbers stand in
`scripts/checks/turns.py`; how the gate takes its turn, in `scripts/checks/turn.sh`. A run of `*:mutation-changed`
stages alone goes by pieces, and what each found is kept: after one it lets the long runs that wait by a ticket go
first. While none waits it goes on in the same turn, with larger pieces. A run goes at full speed, and each of its sets of
tests starts five workers at most, not one for every core: whoever works here has what the queue leaves free.

**The commit gate.** A run of every stage (no stage named, no `--node`) that ends all green writes the working tree's fingerprint to `.quality-reports/green`: the git tree object of every file as it is, changes staged or not and new files git does not ignore (`scripts/checks/commit_gate.py`; the tree is taken when the run starts, and nothing is written if a file changed meanwhile). A copy that holds another git repository has no such tree: the run stops before its first stage and a commit waits until that repository is moved out (`scripts/checks/git_copies.py`, which also tells git which folders are the copy's own). git's `pre-commit` hook (`.githooks/pre-commit`) refuses any commit, by anyone, while the working tree differs from that tree: it holds for a person and for an agent whose session runs from another project and never loads this repository's Claude Code hooks. git's `pre-push` hook (`.githooks/pre-push`, `scripts/checks/push_gate.py`) likewise refuses a push of any commit whose tree no full green run checked, in any copy, however git was started (a script or a program included). Its one exception is a push to a branch `night/<date>/<name>`: unfinished work goes there each evening with no green run, by one command, `.venv/bin/python scripts/checks/night_push.py`, which sends every working copy's changes, stash and local branch GitHub does not hold and says what stayed on the machine and why. Such a push is judged by what it would publish (`scripts/checks/night_scan.py`): a secret, a secret file, an outside e-mail address (anywhere but the designer's drop, whose words are the design's own), a word of the private list when one is set, history from before the repository went public, or a rewrite of the branch keeps it back. `.claude/settings.json` runs the same script before every Bash command of an agent, judging each call in the copy it runs in (the main copy or one of its worktrees): a `git commit` goes through only while that copy's working tree is still its green tree, a `git push` only when HEAD's tree is a tree a full green run checked in any copy (the run also adds it to `.git/quality-green`, which no shell command may write; so a worktree's green run, merged by a fast forward, lets the main copy push it), or when a `git commit` before it in the same command passed. Words a command only prints, searches for or keeps in a variable are text, no call (`scripts/checks/heredocs.py`); handed to anything that may run them, or in a command the gate cannot read whole, they still are. The run itself is outside Claude Code's sandbox (it needs Docker and local ports), so each stage runs under a Seatbelt profile (`scripts/checks/stage_sandbox.py`) that denies writes to the green records, git's config and hooks, `scripts/quality.sh`, `scripts/checks/`, `.githooks/`, git's own configuration, Claude Code's settings and the Python the steps after the stages run on (with `-E -s -S`, outside `.venv`); a test that tries to write them fails (`test_stage_sandbox.py`). Where there is no `sandbox-exec` (Linux for now), a green run records nothing. Anything changed after the green run means running it again. When every file changed since the newest tree in `.git/quality-green` is a document (a Markdown file of `.claude/rules/`, `Docs/`, the root or an app's or package's README, and no test names it, by its path or its file name; `scripts/checks/docs_run.py`), the same command runs only the stages that read text (`DOCS` in `scripts/quality.sh`) and records the tree as green just the same: every tree there passed every stage, or differs from one that did by documents alone. `.quality-reports/green-run` names which run it was, for people only, and `--full` runs every stage anyway. It cannot see a partial commit (the command's own `git add` has not run when it looks); commit everything the run checked.

## Reviewed semantic pairs (the baselines)

jscpd's Type-4 scan compares functions by meaning, so it also finds code that only works on the same subject.
Each pair in the baselines was read (3 Dec 2026, the Gantt's pairs on 4 Dec) and is not a copy. Most of them named
the Python server and its packages, which #18 retired: a fingerprint of code that is gone matches nothing and
leaves the baseline at the next run with the model, which reads the TypeScript server for the first time. Each new
pair it finds is read: a real copy is removed, a pair that only looks alike goes into the baseline with its verdict
here. The aim is an empty baseline: a pair leaves it when the code it names changes.

| Pair                                                          | Why it stays                        |
| ------------------------------------------------------------- | ----------------------------------- |
| tests: `loadPlan.test.ts` refresh / `ganttPage.test.ts` ready | the use case / the props it ends in |

## Commit messages

Not a stage: a message is judged as the commit is made, by `scripts/checks/commit_message.py` (git's `commit-msg`
hook, installed by `bash scripts/setup.sh`). The rule is `.claude/rules/workflow/commit-messages.md`; what the script
refuses, and what it reads in the diff, is its docstring.

## On GitHub

The gate is the local run on the owner's Mac: GitHub repeats no stage and no test by itself, and starts by itself
only what takes a minute or two (`.claude/rules/workflow/github-runs-only-short-work.md`; each workflow's header in
`.github/workflows/` says what it is for). No event starts these two:

- `quality.yml`, the gate on Linux, by hand (Actions → quality → Run workflow): the stages its header names,
  the server's database tests on a throwaway PostgreSQL, and `image` in a job of its own. Linux has no Seatbelt, so
  the stages run unsandboxed there and the run records no green tree. A pull request is not gated there: its branch is
  brought into the Mac's copy and gated (`.claude/rules/agents/cloud-sessions.md`).
- `footprint.yml`, what a release waits for and only Docker can tell: started by the release command on the release's
  branch before it merges the release, it measures how light a new copy is (`scripts/checks/footprint.sh`) and commits
  the numbers onto the release's pull request, and beside that takes a copy of the last Stable to this version. On any
  other branch it only prints the numbers.

One check runs only on GitHub, since it needs Docker, and by itself, since it takes two minutes:
`.github/workflows/copy-back.yml` brings a copy back from an old copy's folder with real containers and a real dump
(`scripts/checks/copy_back.sh`); the workflow's header says when it runs.

The repository is public, so GitHub's own security scanning runs on it at no cost. It is set in the repository's
Settings → Advanced Security, not in a file, so nothing here can switch it off. An alert there is read like a red
stage: fixed, or dismissed with its reason written in the dismissal.

| Scan                             | What it holds                                                                                                                          | Where it runs                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| CodeQL (code scanning)           | security flaws in the TypeScript and JavaScript, the Python checks and the GitHub Actions workflows, with GitHub's default query suite | default setup: every push to `main`, every pull request to it, and once a week (Security → Code scanning) |
| Secret scanning, push protection | a token or key in a commit; a push that carries one is refused                                                                         | every push (Security → Secret scanning)                                                                   |
| Dependabot alerts                | a known advisory in a package the lock files pin                                                                                       | when an advisory is published or the lock file changes (Security → Dependabot)                            |

## Hooks: only what must never happen

Claude Code runs these from `.claude/settings.json`, on the repository's own Python (`.venv`); each is a tested
script in `scripts/checks/` whose docstring says what it holds. Every PreToolUse hook carries `"onFailure": "block"`.
Hooks are kept to rules that must hold every time; everything else is guidance in `AGENTS.md` and `.claude/rules/`,
and code quality is the stages' job. The table below is drawn by `scripts/checks/hook_map.py write`; the stage
`hooks` fails when it is stale.

[//]: # 'hooks:start'

| Event        | Matcher                            | Script                           | Level | What it does                                                                                                         |
| ------------ | ---------------------------------- | -------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------- |
| PreToolUse   | `Bash`                             | `commit_gate.py`                 | deny  | The commit gate: an agent commits or pushes only the tree the last full green quality run checked.                   |
| PreToolUse   | `Bash`                             | `history_guard.py`               | deny  | No command rewrites git history or throws away uncommitted work: refused at the moment it is typed, with the reason. |
| PreToolUse   | `Bash`                             | `sandbox_exit_guard.py`          | deny  | A command that runs outside Claude Code's sandbox runs only from the repository's own root.                          |
| PreToolUse   | `Bash`                             | `database_guard.py`              | deny  | Only the local development database may be wiped or changed by hand; every other one is left alone.                  |
| PreToolUse   | `Bash`                             | `migration_docs_guard.py`        | deny  | A migration or its rollback is written only after this agent asked Context7 how, within the hour.                    |
| PreToolUse   | `Write`, `Edit`, `MultiEdit`       | `migration_docs_guard.py`        | deny  | A migration or its rollback is written only after this agent asked Context7 how, within the hour.                    |
| PreToolUse   | `mcp__.*[Ss]upabase.*`             | `database_guard.py`              | deny  | Only the local development database may be wiped or changed by hand; every other one is left alone.                  |
| PostToolUse  | `mcp__.*[Cc]ontext7.*__query-docs` | `migration_docs_guard.py record` | nudge | A migration or its rollback is written only after this agent asked Context7 how, within the hour.                    |
| SessionStart | `startup`, `clear`, `compact`      | `session_handover.py`            | nudge | Hands a new session what the last one left: the owner's last words and the open items of the task list.              |
| SessionStart | `*`                                | `session_facts.py`               | nudge | Hands every session the repository's state read now: the time, the branch and HEAD, the changes, the commits ahead.  |
| PreCompact   | `manual`, `auto`                   | `compact_keep.py`                | nudge | Keeps the owner's last words and the repository's state word for word before a compaction summarises them.           |

[//]: # 'hooks:end'

**Permissions.** `.claude/settings.json` → `permissions` denies Edit and Write of `.claude/approved-weakenings.json`
and asks the person before any edit of the settings, `.githooks/**`, `scripts/quality.sh`, `scripts/setup.sh`, the
checks' shell scripts and configs in `scripts/checks/`, and the lint configs. Deny beats ask beats allow across every
settings file.
