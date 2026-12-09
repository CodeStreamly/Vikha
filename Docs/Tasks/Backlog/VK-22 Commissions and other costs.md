---
id: VK-22
created: 2026-12-09
needs: [VK-19]
milestone: Money and load
design: canvas-2026-12-04-commissions, canvas-2026-12-09-finance-views (Commissions, Other costs)
---

# Commissions and other costs

**What.** `feeRules` with `onFeeRuleSave` (agreements: a share or a fixed sum of every receipt from a client's
projects, from–until) and the cost kinds the design added to procurements: `fee` (a commission payout naming its
agreement) and `overhead` with a category (rent, bank, accounting, legal, taxes, office, other), one-off or
recurring. A migration carries today's costs over unchanged.

**Done when.** «Commissions» shows each agreement's earned, paid and owed from the real receipts; «Pay €400»
records the payout; «Other costs» lists the company's overheads by category, and the P&L spreads them by hours.
