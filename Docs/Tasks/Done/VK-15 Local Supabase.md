---
id: VK-15
created: 2026-12-08
needs: []
milestone: Foundation
design: none (technical)
---

# Local Supabase

**What.** The database moves from the plain PostgreSQL container to a local Supabase stack (the Supabase CLI under OrbStack), with the data copied over and a dump taken first. Our numbered migrations stay the schema and apply to the Supabase database unchanged; the app reaches it through the same port. Supabase Studio is available locally. Nothing goes to the cloud.

**Done when.** `docker compose up` (or the documented start command) brings up Vikha on local Supabase with all of the owner's data (the same counts of payments, receipts, procurements and settings as before); every quality stage is green, the integration tests run against the Supabase Postgres; `README.md` and `database.md` describe the new setup; the old container and volume stay untouched until the owner removes them.
