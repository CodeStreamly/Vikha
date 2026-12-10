---
id: VK-1
created: 2026-12-08
needs: []
milestone: Foundation
design: every canvas from 2026-12-04 to 2026-12-09 (design system 1796851030-a81b or newer); ask-2026-12-09-host-contract
---

# Take the latest design system

**What.** Copy the designer's latest design system version into `apps/gantt/design-system` and follow its renames on our side: the old global -> `window.Vikha`, storage keys `vikha.*` (keep reading the old keys once), class prefix `vk-`.

**The jump.** We run 1796412702-d9dc (4 Dec); the design since gained the PMBOK 8 registers, three levels of
P&L, budgets by milestone, commissions, pay, acceptance, tasks kept in Vikha and timers. The page passes only the
handlers we have (`onPaymentSave`, `onCostSave`); a window whose handler is absent is read-only, so the new screens
show from today's data and each later task switches one on. What the host owes is `docs/backend.md` in the design
system; types are its `components/index.d.ts`.

**Done when.** The page runs on the new version; `VERSION.json` names it; no old global name left in our code; `public-ready` finds nothing in our own files; the demo data in `bundle.js` and `VERSION.json` holds only invented people, projects and clients (today it holds a real workspace's: its company, people and projects, lines 79, 757, 786, 958-961, 1141); «P&L», «Payments» and «Procurements» show the same totals from our data as before.
