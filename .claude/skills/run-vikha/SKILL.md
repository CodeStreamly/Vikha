---
name: run-vikha
description: Start Vikha locally (local Supabase, then docker compose) and open it at https://vikha-dev.local, on the invented demo studio. Use to run, open, screenshot or check the app.
---

# Running Vikha locally

- From the root: `supabase start --workdir apps/gantt`, then
  `docker compose -f apps/gantt/compose.yaml up -d --build`, and open https://vikha-dev.local. Its addresses, the first
  start, the database and how a change reloads: `apps/gantt/README.md`. A server that imports a package its image
  lacks stops with a log line naming `up -d --build`; a change to `compose.yaml` reaches the running containers only
  after `docker compose up -d` (a container keeps the config it was created with). A team's copy opens at
  `https://<VIKHA_DOMAIN>` (`deploy/README.md`).
- Development runs on the invented demo studio only. `bash scripts/seed.sh` starts it over: on a database that holds
  data the script deletes it (a dump is kept) once `replace` is typed. The owner uses that data, so type it only on
  his yes; to start the app as it is, use the two commands above. Never copy anything from a team's folders into git.
- A fix the owner checks in a team's copy on this Mac goes there before its gate and its commit:
  `.venv/bin/python scripts/checks/try_in_copy.py <the copy's folder>` builds the working tree's image and runs the
  copy on it in minutes, its other settings as they were; the gate and the commit follow while he looks. It leaves the sandbox
  only for the copy folder named word for word in the untracked `.claude/settings.local.json`, never with a pattern.
