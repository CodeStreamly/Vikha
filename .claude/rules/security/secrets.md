---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/server/src/wiring.ts'
  - 'apps/*/web/src/infrastructure/**'
  - 'apps/*/compose.yaml'
  - 'apps/*/.env.example'
---

# Secrets never reach git, logs, errors or the page

- Secrets live outside the repository (`apps/gantt/.env` points at them) and never in git, logs, error messages,
  test fixtures or a task file. `.env.example` lists names only.
- A token the app holds (Jira, Google) is read only where it is used (`infrastructure/`), is never sent to the page,
  and is kept in the database only sealed (AES-256-GCM) with the copy's key, a file outside the database
  (`VIKHA_KEY_FILE`, `/data/workspace.key` by default, made on the first start, owner-readable only), or `VIKHA_KEY`
  from the environment where no disk lasts: a dump of the database holds no token it could give away
  (`infrastructure/sealing.ts`).
- A secret that reached git is rotated, not only removed.
