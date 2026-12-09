---
id: VK-20
created: 2026-12-09
needs: [VK-19]
milestone: Money and load
design: canvas-2026-12-08-milestone-budgets, -margin-by-milestone; ask-2026-12-09-billable-pnl (4.3)
---

# Budgets by milestone

**What.** `budgets` with `onBudgetSave` (budget.set) and `baselines` with `onBaselineSave` (baseline.add): a
project's budget, its currency, the contingency and management reserves, and its split over milestones
(`budgets[].milestones`: epic key → amount). The P&L by milestone, forecast (EAC) and variance are the page's
arithmetic over the stored budget, hours and rates.

**Done when.** The owner sets a project's budget split over its milestones; the project's money window shows each
milestone's budget, forecast and variance; a split above the budget is refused with the reason; «Forecast over
budget» appears where a milestone's forecast passes its share.
