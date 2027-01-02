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

# A change is breaking when a self-hoster must act by hand

A change is breaking when **someone who hosts Vikha must do something by hand** to upgrade:

- a new required setting (a new name in an `.env.example`, a setting with no default);
- a manual migration step, or a migration that drops, renames or changes the type of anything (a constraint
  dropped and added again under its name on its table in the same file, to widen it, is no drop, and neither is
  `drop not null`, which only lets a column be empty);
- a removed or changed HTTP endpoint or MCP tool, or a changed answer an outside client reads.

Mark it: `feat(VH-52)!: ...` and a footer that says what the self-hoster must do:

```
feat(VH-52)!: sign-in with Google

BREAKING CHANGE: set SUPABASE_AUTH_GOOGLE_CLIENT_ID before upgrading.
```

`scripts/checks/commit_message.py` finds the first two kinds and the removed routes in the diff and refuses a
message without `!` or the footer, and refuses any breaking commit (found or marked) whose diff adds no upgrade file
(`versioning/upgrade-files.md`). Before `1.0.0` a breaking change makes a minor release (release-please's `bump-minor-pre-major`).

Before `1.0.0` it is made at once; from `1.0.0` in two steps, the old way kept two weeks (`versioning/compatibility.md`).
