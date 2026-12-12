---
id: VK-53
created: 2026-12-12
needs: []
milestone: Foundation
design: none
---

# A production database is read-only for agents

**Why.** The owner's rule: an agent never changes a production database by hand, even with his yes: no write, no
migration, no delete, no schema change. Production data changes only through a script or a use case in the code,
with a dry run checked first, then run as written. `scripts/checks/database_guard.py` today refuses only commands
that destroy a database (`db reset`, `dropdb`, `DROP`/`TRUNCATE` through `psql`, volume removal). It lets these
through:

- `supabase db push` / `supabase migration up` against a linked or remote project;
- `psql` (or any client) to a non-local host sending `INSERT`, `UPDATE`, `DELETE`, `ALTER`, `CREATE`, `GRANT`;
- the Supabase MCP tools that change a remote project (`execute_sql` with a write, `apply_migration`, branch
  merges and resets). This is not a Bash call, so the Bash hook never sees it.

**What.**

- database_guard denies, level deny with no ask, every hand-made change to a database that is not the local
  development one. That covers a write, a migration, a schema change and a delete, whether sent from the shell or
  through an MCP tool (a second matcher on `mcp__.*supabase.*`).
- Reads pass: `SELECT`, `\d`, `list_tables`, logs, advisors.
- "Local" means the hosts and ports of `supabase start` in `apps/gantt` (127.0.0.1, 63222/63223). Anything else
  counts as production. An unknown host is denied (the guard fails closed).
- The way through stays a script or use case committed in the repository, with a `--dry-run` that runs first. The
  guard lets that script through by its path, never by its arguments.
- Regression rows for each shape above in `test_database_guard.py`. Sweep `Docs/Quality.md` → Hooks, the docstring
  and `.claude/rules/database.md`.

**Done when.**

- Every shape above is denied with a reason that names the rule.
- Reads to the same hosts pass.
- The local development database still takes migrations from `supabase migration up` run locally.
- The gate is green.
