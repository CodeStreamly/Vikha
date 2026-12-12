---
id: VK-52
created: 2026-12-12
needs: []
milestone: Foundation
design: none yet (the workspace switcher and the first-run wizard exist in the design system)
---

# A new install opens on a demo workspace

**Why.** Someone who installs Vikha sees an empty chart and cannot tell what it does. The invented data we develop
and test on (`apps/gantt/seed/`: Acme, Lumen Works, Nadia, Omar...) shows it at once.

**What.**

- A fresh install (empty database) creates one workspace, «Demo», filled from the seed: projects, milestones, work,
  people, time off, payments, costs. The same seed the tests and the development copy use, one source.
- The person sees it first, can look around, then makes their own workspace (the first-run wizard) and switches.
- The demo can be deleted (Settings → the workspace → Delete, asked once) or kept; nothing else depends on it.
  Deleting it removes only its rows (`workspace_id`), never another workspace's.
- An upgrade never re-creates a deleted demo and never touches a kept one.
- The demo never reads a connector (no Jira): its data is local.

**Done when.** On an empty database `docker compose up` opens on «Demo» with the seed's projects on the chart; a
second workspace can be made and the demo deleted, and the other workspace's rows stay; an upgrade after the delete
does not bring the demo back; the gate is green.
