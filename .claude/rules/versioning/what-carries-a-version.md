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

# One product version for the server and the page, in SemVer

- **One product version** for the server and the page: they ship together. SemVer, `0.x` while Vikha is a beta
  (`product/releases.md`). It lives in `version.txt` at the root (and the README's badge); the server reads it when it
  starts and answers it at `/health` (`version`).
- **The development copy is no release**: it says the version after the last one (`0.13.3-dev` after `0.13.2`), the
  commit its checkout is at and when its code was loaded, by itself (`apps/gantt/server/src/updateEnvironment.ts`).
- **The plugin `plugins/vikha-time`** has its own version, in `.claude-plugin/plugin.json`, its own changelog and
  its own tags (`vikha-time-vX.Y.Z`). The product's tags are `vikha-vX.Y.Z`.
- **A build** (a Docker image) is tagged with the version and the short commit: `0.4.0+<sha>`.
- **MCP** is versioned by its protocol (`2026-07-28`) plus the server's version; **a public API**, when one exists,
  by its path (`/v1`); **the database schema** by its last migration's moment.
