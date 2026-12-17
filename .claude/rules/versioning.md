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
message without `!` or the footer. Before `1.0.0` a breaking change makes a minor release (release-please's
`bump-minor-pre-major`).

## Migrations

Forward only, one file each, made by `supabase migration new` (`database.md`). A migration git tracks is never edited or overwritten: a fix is a new migration. Never delete data in one (`workflow.md`).
