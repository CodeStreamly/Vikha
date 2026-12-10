---
id: VK-40
created: 2026-12-10
needs: [VK-39]
milestone: Foundation
design: none
---

# Develop here, run a workspace's own copy elsewhere

**Why.** This repository is where Vikha is developed, with invented data only. A team that uses Vikha (the owner's
company is the first) runs its own copy, with its own database, secrets and backups, in a folder of its own outside
this repository, and works there with its own agent. Today the app in `apps/gantt` reads the company's folders
through `apps/gantt/.env`: development and use are mixed.

**What.**

- Development runs on seeded, invented data only (`apps/gantt/.env.example`, a seed script); no path to a
  company's folder in the development setup.
- A self-hosted copy: a compose file and a short guide in the repository (`deploy/`), which run a released image
  (a tag, never a working tree) with a compose project name of its own, so its containers and database volume never
  share a name with development's. The team's folder holds only `.env`, its data folders and its dumps (VK-39).
- Upgrading the copy is one command: pull the next tag, take a dump, start; a failed start restores the dump.

**Done when.** Development starts and shows the invented workspace with no company folder present; a copy started
from `deploy/` in another folder shows that folder's data; stopping or wiping one leaves the other untouched.
