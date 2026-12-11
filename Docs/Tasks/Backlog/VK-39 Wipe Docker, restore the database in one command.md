---
id: VK-39
created: 2026-12-10
needs: []
milestone: Foundation
design: none
---

# Wipe Docker, restore the database in one command

**Status.** Built: the stop dump (`backup` in `apps/gantt/compose.yaml` dumps on SIGTERM), `scripts/restore.sh`
(with `scripts/backups.sh`), the stage `restore` (`scripts/checks/restore_check.sh`) and their tests
(`scripts/checks/tests/test_backups.py`, on stubs). Waits for the live check with the owner: remove the volume,
`bash scripts/restore.sh`, rows per table before and after; and a first run of the stage `restore` on the real dumps.

**Why.** The owner cleans Docker now and then. The workspace database lives in a named Docker volume
(`vikha_gantt-db`), so Docker Desktop's "Clean / Purge data", `docker volume prune -a` or `docker volume rm` take it
with them. `docker system prune`, even with `--volumes`, does not: that flag prunes anonymous volumes only. The data
must survive any cleaning, and the owner must not need to know how.

**What.** The database stays in its volume, where Postgres runs fastest on a Mac. Its dumps go to a folder the
workspace chooses in its `.env`, beside the secrets, team, finance and backups folders that are already set there.
The daily dump to `VIKHA_BACKUPS` exists already. What is missing:

- a dump right before any stop of the stack, so a cleaning loses nothing done since the last daily dump;
- one command, `bash scripts/restore.sh`, that starts the stack on an empty volume and loads the newest dump, and
  says which dump it loaded and from when;
- a check that a dump really restores: the quality run loads the newest dump into a throwaway database.

The owner's whole procedure is: 1) clean Docker; 2) `bash scripts/restore.sh`.

**Done when.**

- After the volume is removed by hand, `bash scripts/restore.sh` brings the app back with the same data, checked by
  counting rows per table before and after.
- The dump folder never goes into git (outside every repository, or ignored by its own) and comes only from the workspace's `.env`.
- When the database moves to Supabase, this task's restore is reviewed: the cloud keeps its own backups.
