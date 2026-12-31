---
title: 'When money is expected, late or paid'
description: 'The day a payment is expected, when it is late, and what counts as paid.'
---

A payment that is not paid has one expected day and one state, the same on the timeline, in the table by month and in
the problems. Once paid, it stands on the day its last money came.

- **The expected day.** An advance, or a payment with no milestone: its day by contract. A payment on acceptance: the
  day of its first invoice plus the days to pay. With no invoice it is a forecast: the milestone's due day, or the day
  it was closed, plus the days to pay. Say Harbor's milestone is due on 1 March with 10 days to pay: the forecast is 11
  March, and an invoice of 5 March makes it 15 March.
- **Never late.** With no day agreed, or a milestone with no day and no invoice, it is expected in no month and is never
  late. Nor is one with no amount, in question or taken out, and it is in no total.
- **Late.** From the next day on, while it is not paid; a forecast is never late. When nothing came it is «Not
  confirmed», until you press «The money has not come» in the payment. Then it is «Overdue», with the days since the
  expected day. You can take the mark off, and it stops counting if the expected day moves past it.
- **Came in part.** Such a payment is never overdue: once its day has passed, the problems ask about the rest, unless
  that day is only a forecast.
- **Paid.** The «Paid» button offers what is still to come; a smaller sum is a part, and the parts add up. At 95
  percent of the amount, or the share your first payments file named, it is paid, and the rest is expected no more.
- **Who may.** Whoever may change money, in the projects they see; adding is a right of its own. One who sees the
  acceptance of a milestone and not its money is told what is expected and when, with no amount.
- **With an agent.** `read_payments` gives payments with their invoices and receipts, but not the expected day;
  `read_plan` names it for the late ones, in the problems. `record_receipt` adds a receipt, `add_payment` a payment,
  `say_money_not_come` the mark. A payment is changed, taken out and put back by an agent too.

In which currency the sums are, and at which rate: [Currencies and rates](rates.md).

## Not yet

- An invoice added on the page (#567): with none from the file, a payment on acceptance stays a forecast, never late
- A payment with no agreed day listed as such (#792)
- The day up to which the incoming money is known, so that a payment is called overdue by itself (#824)
- The day counted from the client's acceptance (#21) and from the contract's own days (#597)
- A payment tied to a milestone or another event on the page (#572): today the tie comes with the file

Where the truth is:
[the day and lateness](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/paymentDue.ts),
[receipts](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/recording.ts).
