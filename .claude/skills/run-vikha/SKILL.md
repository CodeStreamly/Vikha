---
name: run-vikha
description: Start Vikha locally (local Supabase, then docker compose) and open it at https://vikha.local, on the invented demo studio. Use to run, open, screenshot or check the app.
---

# Running Vikha locally

- `supabase start --workdir apps/gantt` (the database, local Supabase; Studio at http://127.0.0.1:63223), then
  `docker compose -f apps/gantt/compose.yaml up -d --build` (OrbStack): https://vikha.local, the one address to open
  (`127.0.0.1:63200` is for scripts and checks; OrbStack's automatic `<service>.vikha-dev.orb.local` names are not
  addresses of the app). A team's copy opens at `https://<VIKHA_DOMAIN>` (`deploy/README.md`). The
  server and the page reload by themselves on a change; rebuild only when a lock file changes (a server that
  imports a package its image lacks stops with a log line naming `up -d --build`). A change to
  `compose.yaml` reaches the running containers only after `docker compose up -d` (a container keeps the config it
  was created with).
- Development runs on the invented demo studio only: `apps/gantt/.env` copied from `.env.example` points at
  `.workspace/` (git ignores it), `bash scripts/seed.sh` starts it empty, and the first person to sign in gets the
  demo. On a database that holds data the script deletes it (a dump is kept) once `replace` is typed: the owner uses
  that data, so type it only on his yes; to start the app as it is, use the two commands above. A team's own data lives in its copy's folder outside the repository, run from a released image (`deploy/README.md`).
  Never copy anything from a team's folders into git.
- A fix the owner checks in a team's copy on this Mac goes there before its gate and its commit:
  `.venv/bin/python scripts/checks/try_in_copy.py <the copy's folder>` builds the working tree's image and runs the
  copy on it in minutes, its other settings as they were; the gate and the commit follow while he looks. It leaves the sandbox
  only for the copy folder named word for word in the untracked `.claude/settings.local.json`, never with a pattern.
