---
id: VK-54
created: 2026-12-12
needs: []
milestone: Foundation
design: none
---

# The team works in its own copy, development runs on invented data

**Why.** The development copy (the main checkout, http://127.0.0.1:63200) still reads a real workspace's data: its
`.env` points at that team's Jira, finance and calendar folders, and its database holds their payments. The rule
(`workflow.md` → Running it) is that development runs only on the invented seed. The team's own copy, run from a
released image (`deploy/`, http://127.0.0.1:63300), exists but was behind. The owner agreed on 12 Dec 2026 to
separate the two.

**State, read 12 Dec 2026 11:40.**

- 63300 had never pulled Jira. After one `POST /api/refresh` it shows the same items (956), people (8), costs (30),
  time off (4) and worklogs (450) as 63200.
- 63300 lacks 7 payments and one project's payments that were entered on 63200 since the copy was made. Every
  payment and cost id on 63300 is also on 63200, so 63300 holds nothing of its own.

**What.**

1. Back up both databases first: each through its `backup` service (`apps/gantt/compose.yaml` and
   `deploy/compose.yaml`; `scripts/backups.sh` lists the dumps). Each dump is kept. Nothing is deleted before both dumps exist and are read back with
   `pg_restore --list`.
2. Move the workspace's data from the dev database into the copy's. Follow the documented way
   (`deploy/README.md` → Restore). It loads into an empty database, so the copy's old database is set aside:
   rename the volume, or restore into a fresh one and switch to it. Never drop it. Check in Context7 how to do this
   for the PostgreSQL and Supabase versions in use. The owner confirms that one step before it runs.
3. Check the copy against the dev answers: the same payments (50), costs, projects. Then tell the owner that
   63300 is the copy to work in.
4. Point the dev copy at the invented workspace: `.env` from `.env.example` (seed folders, `.workspace/`), and
   `bash scripts/seed.sh`. The dev database's real data stays in the step-1 dump only; it is not deleted by hand.
5. The team is a user like any other, so its install looks like any user's. Its folder is named `vikha` inside the
   team's own folder. Its compose project is `vikha` (`COMPOSE_PROJECT_NAME` in its `.env`); development's compose
   project and Supabase `project_id` are `vikha-dev`, so they never share containers or volumes. The rename happens together with step 2, onto the fresh volume, and the old folder and volume are kept
   until the owner says they can go. `deploy/INSTALL.md` says to set the project name.
6. Make it hold: a check that refuses a dev `.env` pointing outside `apps/gantt/seed/` and `.workspace/`.

**Done when.**

- 63300 shows the team's full data: the payment and project counts match 63200's dump.
- 63200 shows only the invented workspace.
- Both dumps from step 1 exist.
- The gate is green.
