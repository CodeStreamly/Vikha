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

# Commit messages decide the next version

Conventional Commits, the task's issue as scope: `feat(#52): ...`, `fix(#21): ...`, `docs: ...`, `chore: ...`
(`.claude/rules/workflow/` lists the types). `feat` makes a minor release, `fix` and `perf` a patch, the rest
none.
