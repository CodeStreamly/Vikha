---
title: 'Currencies and rates'
description: 'In which currency each sum is shown, and at which rate money in another currency is counted.'
---

You see what a project brings in one currency, even when clients pay in several.

- **A payment** keeps its own currency, and what came for it is recorded in the same one.
- **A project's total** is in its payments' currency when all share it, else in dollars.
- **«Money by month»**, and profit and loss, are always in dollars.
- **Money that came**, by month, in profit and loss and in a project's total in dollars, counts at the rate of its day,
  kept with it: the National Bank of Ukraine's, one you typed, or the one your payments file gave. Hryvnias have a
  rate too.
- **All other money** counts at the planning rate of its currency. Your first payments file may give those rates; a
  later file does not change them. For any other currency Vikha takes the National Bank's rate on the day it is first
  used.
- **A planning rate stays as it was taken.** The bank's rate moves every day, your totals do not move with it.
- **Which currencies.** A payment may be in any the National Bank has a rate for, about forty, or your file gave one
  for. Another one is not offered. While no rates come, the latest of the last ten days stand in; with none, you choose
  among the currencies that have a rate already.
- **No planning rate.** Money in a currency neither your file nor the bank has a rate for counts one to one with the
  dollar, and nothing says so. Check the totals of such a project by hand.
- **No rate for the day.** A receipt from the file with none counts at the planning rate: its month is marked «≈», and
  the problems ask for the rate.
- **Who may.** Rates and totals are seen by whoever sees the money; a rate is typed by whoever may change it, with the
  money that came.
- **With an agent.** `record_receipt` takes the National Bank's rate unless told another; `read_rate` tells the rate of
  a day.

What is expected and when: [When money is expected, late or paid](expected.md).

## Not yet

- Money that came in another currency than the payment's, and a difference closed with a reason (#568)
- A planning rate of your own, whose rate it is beside the sum, and money with no rate left out of the total (#791)

Where the truth is: [the sums](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/design-system/bundle.js),
[the planning rates](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/planningRates.ts).
