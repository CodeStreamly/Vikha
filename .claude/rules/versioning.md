---
paths:
  - 'CHANGELOG.md'
  - '**/CHANGELOG.md'
  - '.release-please-manifest.json'
  - 'release-please-config.json'
  - 'version.txt'
  - '**/package.json'
  - 'plugins/**/plugin.json'
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/.env.example'
  - 'apps/*/compose.yaml'
  - '.github/workflows/**'
  - 'deploy/**'
---

# Versions, releases and breaking changes

The decision and its reasons: `Docs/Stack.md` → Versions.

## What carries a version

- **One product version** for the server and the page: they ship together. SemVer, `0.x` until the first team runs its own
  copy, `1.0.0` then. It lives in `version.txt` at the root (and the README's badge); the server reads it when it starts
  and answers it at `/health` (`version`).
- **The plugin `plugins/vikha-time`** has its own version, in `.claude-plugin/plugin.json`, its own changelog and
  its own tags (`vikha-time-vX.Y.Z`). The product's tags are `vikha-vX.Y.Z`.
- **A build** (a Docker image) is tagged with the version and the short commit: `0.4.0+<sha>`.
- **MCP** is versioned by its protocol (`2026-07-28`) plus the server's version; **a public API**, when one exists,
  by its path (`/v1`); **the database schema** by its last migration's moment.

## Who changes a version: release-please, nobody else

- `CHANGELOG.md` (both), `.release-please-manifest.json`, `version.txt` and every `version` field of a
  `package.json` or `plugin.json` are written only by release-please, from the commit messages. Never edit them by
  hand: describe the change in the commit message instead.
- release-please keeps one release pull request open. A release happens when the agent merges it, once the work the
  owner asked for is pushed and its workflows are green: `.venv/bin/python scripts/checks/release_merge.py` (outside
  the sandbox, in that exact form) squash-merges release-please's pull request and no other; nothing merges it on a
  schedule.
- **One release per batch, not per task.** `main` is the staging line: each task lands there after its green run and
  no copy sees it; the release pull request gathers them. The agent merges it once the batch of tasks the owner named
  is done (or he asks for a release), and does not wait on GitHub's checks between tasks.

## Commit messages

Conventional Commits, the task's issue as scope: `feat(#52): ...`, `fix(#21): ...`, `docs: ...`, `chore: ...`
(`.claude/rules/workflow.md` lists the types). `feat` makes a minor release, `fix` and `perf` a patch, the rest
none.

## What is a major (breaking) change

A change is breaking when **someone who hosts Vikha must do something by hand** to upgrade:

- a new required setting (a new name in an `.env.example`, a setting with no default);
- a manual migration step, or a migration that drops, renames or changes the type of anything (a constraint
  dropped and added again under its name on its table in the same file, to widen it, is no drop);
- a removed or changed HTTP endpoint or MCP tool, or a changed answer an outside client reads.

Mark it: `feat(VK-8)!: ...` and a footer that says what the self-hoster must do:

```
feat(VK-8)!: sign-in with Google

BREAKING CHANGE: set SUPABASE_AUTH_GOOGLE_CLIENT_ID before upgrading.
```

`scripts/checks/commit_message.py` finds the first two kinds and the removed routes in the diff and refuses a
message without `!` or the footer, and refuses any breaking commit (found or marked) whose diff adds no upgrade file
(below). Before `1.0.0` a breaking change makes a minor release (release-please's `bump-minor-pre-major`).

## Upgrade files

What a copy must do for a breaking release is written once, for agents and for `deploy/upgrade.sh`, in
`deploy/upgrades/<the version it ships in>.json`; the footer only names it. The shape is
`scripts/checks/upgrade_files.py`, its checks `scripts/checks/upgrade_check.py` (run in the release workflow); in
short: `version`, `breaking`, `min_from` (the
oldest version that may upgrade to it at once, or `null`), `stop` (every copy installs it on its way), `summary`,
`steps` (each `id`, `runs` `sql` or `shell`, `what`, `applies_if`, `do`, `verify`, `undo`), `replace` (the bundle's
files and the updater), `post_checks` and `rollback`. JSON, not YAML: no YAML parser is in the checks' catalog or on
a copy's machine (`Docs/Stack.md` → Versions).

- **Never assume the previous version.** A step is chosen by the copy's version (the plan,
  `apps/gantt/server/src/interface/upgradePlan.ts`) and then runs only where its `applies_if` holds on the copy, so a
  copy from any older version gets only what it lacks: a check reads, never writes (`sql` checks run in a read-only
  transaction and hold when they print `t`; `shell` checks hold on exit 0).
- **Check first.** Every step has its `applies_if` and its `verify`; the release's `post_checks` run once the new
  version answers. A step is safe to run twice.
- **One action per step**, in the imperative (`Rename the recorded migration ...`), its `do` the exact command or
  statement, never a description of one; its `undo` the exact way back.
- A step's commands hold no `"`, `$`, backquote or line break: the notes quote them whole.
- The release joins the files into `upgrade-manifest.json` (`scripts/bundle.sh`), attaches it with the bundle, and
  opens its notes with an «Upgrade» section written from them (`scripts/checks/upgrade_notes.py`), never from the
  commit footers. `deploy/llms.txt` points an agent at them.

## Migrations

Forward only, one file each, made by `supabase migration new` (`database.md`). A migration git tracks is never edited or overwritten: a fix is a new migration. Never delete data in one (`workflow.md`).
