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

# Migrations go forward only, one file each

Forward only, one file each, made by `supabase migration new` (`database/`). A migration git tracks is never edited or overwritten: a fix is a new migration. Never delete data in one (`workflow/`).
