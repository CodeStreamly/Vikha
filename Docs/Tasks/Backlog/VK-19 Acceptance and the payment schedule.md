---
id: VK-19
created: 2026-12-09
needs: [VK-1, VK-16]
milestone: Money and load
design: canvas-2026-12-09-pay-on-acceptance, -acceptance, -acceptance-pmbok; docs/backend.md 2-3
---

# Acceptance and the payment schedule

**What.** The first of the money lists the design expects from its host (`docs/backend.md`), and the shared way
every later list is stored: one table per list with `workspace_id`, the save contract (`onXSave(record, change)`;
resolve with the saved record and its change appended to `log` with the server's `at` and `by`; reject with a message
the reader can act on), every change in the audit log with its `action`. Then `acceptance` with `onAcceptanceSave`
(acceptance.edit / check / submit / accept / reject): a milestone's acceptance and its steps. A payment on acceptance
now follows the acceptance, not Jira's Done: invoiced → invoice day + terms, else accepted day + terms, else a forecast
from the milestone; the page computes it, the server stores the acceptance and the invoice.

**Done when.** The owner records a milestone's hand-over, a sent-back, the acceptance and an early invoice on the
page; «Payments» shows each payment's expected day and its basis from those records; a reload shows exactly what was
saved; a failed save keeps the form with the reason; the shared list storage has its own tests.
