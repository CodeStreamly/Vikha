---
id: VK-21
created: 2026-12-09
needs: [VK-19]
milestone: Money and load
design: canvas-2026-12-09-finance-views (Salaries), -billable-pnl (the bench, split by hand)
---

# People's rates and pay

**What.** The lists behind «Pay» and labour in the P&L: `rates` (`onRateSave`: hourly or monthly salary, from a
day), `bonuses` (`onBonusSave`: a project's or the company's), `payroll` (`onPayrollSave`: payouts for a month),
`shares` (`onShareSave`, share.set / share.delete: a salary's month split by hand, marked as an estimate). Rates
and pay are closed fields: only the money area reads them (until VK-8 the owner alone uses the page).

**Done when.** Each person has a rate; «Pay» shows a month's due, paid and owed per person; a payout and a bonus
are saved with their comment; a split month reads «≈» in the P&L; «Pay not paid» appears for a month that ended
with pay owed.
