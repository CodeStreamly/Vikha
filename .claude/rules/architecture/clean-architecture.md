---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Dependencies point inward only, on both sides

This describes today's code, on its stack: TypeScript everywhere, Hono, Kysely, zod, PostgreSQL
(the local Supabase's).

Dependencies point inward only. The gates check it on every run; a red gate is fixed, never silenced.
