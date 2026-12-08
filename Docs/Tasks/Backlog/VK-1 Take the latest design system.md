---
id: VK-1
created: 2026-12-08
needs: []
design: canvas-2026-12-08-vekha-names-and-company-slot, -tasks-board, -board-carrying, -board-folding, -jira-two-way
---

# Take the latest design system

**What.** Copy the designer's latest design system version into `apps/gantt/design-system` and follow its renames on our side: `window.ConeRedGantt` -> `window.Vekha`, storage keys `vekha.*` (keep reading the old keys once), class prefix `vk-`.

**Done when.** The page runs on the new version; `VERSION.json` names it; no `ConeRedGantt` left in our code; `public-ready` finds nothing in our own files.
