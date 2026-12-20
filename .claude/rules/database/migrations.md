---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# A migration is made by the CLI and never edited

The schema is the SQL files in `apps/gantt/supabase/migrations/`, laid out as the Supabase CLI lays them out and
applied by the app at start, in order, each exactly once (`schema_migrations`,
`src/infrastructure/database/connection.ts`): a team's copy has no CLI. A version in `schema_migrations` that no file
holds stops the start before any SQL runs, naming it (`test/integration/migrationHistory.test.ts`), as Supabase's
own runner does. Queries go through Kysely, typed by
`schema.ts`. Its way back: `database/migration-rollbacks.md`; how it is written: `database/migrations-from-the-docs.md`;
the rows it must keep: `database/migrations-keep-the-data.md`.

- **The Supabase CLI makes the file, never a hand.** Before a schema change, read the CLI's own guide
  (`SUPABASE_TELEMETRY_DISABLED=1 supabase skill display migrations`), then
  `supabase migration new <snake_what_it_does> --workdir apps/gantt`: it writes the empty
  `<UTC YYYYMMDDHHmmss>_<name>.sql`, and the SQL is written into it. A file is never created or renamed by hand
  (`test/architecture/migrations.test.ts` refuses another shape, a moment that is no real one, two at one second).
  The SQL is written, not generated: the CLI's declarative schema (pg-delta) is still alpha.
- **A migration that has been committed is never edited.** Every change is a new file. The only exception is a
  comment fix before anyone has run it.
- **The file's header** says what it does, which tables it touches and anything destructive; SQL in lower case.
