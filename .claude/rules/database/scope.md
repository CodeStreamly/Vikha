---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# The schema changes only through migrations, and queries go through Kysely

How the schema changes and how a query reaches PostgreSQL. Today it is the Postgres of a local Supabase stack
(`apps/gantt/supabase`, the Supabase CLI under OrbStack, VK-15): the app connects as its own role `vikha` (no
superuser; it owns the tables in `public`; `supabase/app-role.sh`), and Supabase's own schemas stay Supabase's. Next
it moves to Supabase in the cloud (`product/`); everything here is written to carry over unchanged. The
development stack holds only the invented demo studio: wiping it (`supabase db reset --workdir apps/gantt`, `supabase stop --no-backup --workdir apps/gantt`; the
folder is named, so no other project's stack on the machine is touched; run from the repository's root as the line's first command, before anything that could move the shell or change a link; no `.env*` there may set a `SUPABASE_*` value: a value of Vikha's own there, such as a provider's secret, takes a `VIKHA_` name and `supabase/config.jsonc` reads it with `env(VIKHA_...)`; the guard's refusal names the file and the value) is allowed, and `bash scripts/seed.sh` starts the demo again.
Who may see which rows: `security/`.
