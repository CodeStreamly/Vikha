---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# An agent changes no database by hand but the local development one

An agent never changes a database by hand unless it is the local development one (`supabase start` in `apps/gantt`:
127.0.0.1, port 63222). That covers a write, a migration, a schema change and a delete, sent from the shell (`psql`,
`pg_restore`, `supabase db push` / `migration up` with `--remote`, `--linked` or `--db-url`) or through a Supabase
MCP tool (`execute_sql` with a write, `apply_migration`, branch merges and resets). It holds even with the owner's
yes. Any other host, and a target the agent cannot name (a `$VARIABLE`, no host at all), counts as production.
Reads pass: `SELECT`, `\d`, `list_tables`, logs, advisors.

Production data changes only through a script or a use case committed in the repository, with a `--dry-run` that
runs first and is read, then run as written. Enforced by `scripts/checks/database_guard.py` (Bash and the
`mcp__.*[Ss]upabase.*` tools, level deny, no ask). It reads through wrappers (`bash -c`, `eval`, `timeout`,
`sudo`, `xargs`) and counts a local session that moves on (`\c`, `\!`) as production; it matches text, so its known
gaps are listed in `scripts/checks/database_production.py`.
