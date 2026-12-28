---
title: 'Currencies and rates'
description: 'In which currency each sum is shown, and at which rate money in another currency is counted.'
---

You see what a project brings in one currency, even when clients pay in several.

- **A payment** keeps its own currency, and what came for it is recorded in the same one.
- **A project's total** is in its payments' currency when all share it, else in dollars.
- **«Money by month»**, and profit and loss, are always in dollars.
- **Money that came**, by month, in profit and loss and in a project's total in dollars, counts at the rate of its day,
  kept with it: the National Bank of Ukraine's, one you typed, or the one your payments file gave.
- **All other money** counts at the planning rate of its currency. Those rates come with your first payments file; a
  later file does not change them.
- **No planning rate.** A currency your first file gave no rate for counts one to one with the dollar, and nothing says
  so. Check the totals of such a project by hand.
- **No rate for the day.** A receipt from the file with none counts at the planning rate: its month is marked «≈», and
  the problems ask for the rate.
- **Who may.** Rates and totals are seen by whoever sees the money; a rate is typed by whoever may change it, with the
  money that came.
- **With an agent.** `record_receipt` takes the National Bank's rate unless told another; `read_rate` tells the rate of
  a day.

What is expected and when: [When money is expected, late or paid](expected.md).

## Not yet

- Money that came in another currency than the payment's, and a difference closed with a reason (#568)
- A currency with no planning rate said so, instead of counted as the dollar (#791)

Where the truth is: [the sums](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/design-system/bundle.js),
[the first file](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/importing.ts).
