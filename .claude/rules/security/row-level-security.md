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

# Every table runs row-level security from the migration that creates it

- Every table in `public` runs `ENABLE ROW LEVEL SECURITY` in the migration that creates it
  (`server/test/architecture/rowSecurity.test.ts`); `anon` and `authenticated` hold no grant on any of them
  (`test/integration/privileges.test.ts`). The app's role owns the tables and is not held by policies.
- No function or sequence in `public` is open to `PUBLIC`, `anon` or `authenticated`: PostgreSQL grants EXECUTE on a
  new function to every role and Supabase's Data API exposes it, so the app's role creates its functions without
  that grant (its default privileges), and the same test makes one after the migrations and refuses any grant on it.
- Once people sign in through Supabase, a table with workspace data gets a policy per role (`TO authenticated`),
  using `(SELECT auth.uid())` wrapped so it is evaluated once.
- A `SECURITY DEFINER` function sets `search_path = ''`, names every object with its schema, and revokes
  `EXECUTE` from `public, anon`.
- The `service_role` key bypasses every policy: it lives only on the server, never in the page's bundle or a
  variable the browser can read.
