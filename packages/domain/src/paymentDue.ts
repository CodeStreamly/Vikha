// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day a payment is expected: the day the page draws its coin on and calls it overdue after.
 *
 * @remarks
 * The design system's `GanttPay.info` (`expected`, `basis`). A prepayment (`before`) and a payment of no milestone
 * are expected on their day by contract. A payment on acceptance (`after`, the default) follows its milestone: its
 * first invoice's day plus its terms once one went out, else a forecast, the milestone's due day (or the day it closed,
 * once done) plus its terms; none when the milestone has neither. The plan holds no client's acceptance yet, so the
 * design system's third basis, the day the client accepted, never applies.
 */
import { addDays } from './days.ts';
import type { GanttItem, GanttPayment, IsoDate } from './plan.ts';

/** What a payment's expected day is counted from: its contract, its first invoice, or a forecast from its milestone. */
export type DueBasis = 'contract' | 'invoice' | 'forecast';

/** A payment's expected day and what it is counted from; the day is null for a forecast with no day to count from. */
export interface ExpectedDue {
  readonly day: IsoDate | null;
  readonly basis: DueBasis;
}

/** The day a payment's first invoice went out; null before any did. */
function firstInvoice(payment: GanttPayment): IsoDate | null {
  const [first = null] = payment.invoices.map(({ date }) => date).sort();
  return first;
}

/** The day a milestone's payment is forecast from: the day it closed once done, else its due day. */
function forecastFrom(milestone: GanttItem): IsoDate | null {
  return milestone.cat === 'done' && milestone.closed !== null ? milestone.closed : milestone.due;
}

/** The day a payment is expected, among the plan's items its milestone is found in. */
export function expectedDue(items: readonly GanttItem[], payment: GanttPayment): ExpectedDue {
  const milestone = items.find(({ key }) => key === payment.epic);
  if (milestone === undefined || payment.trigger === 'before') return { day: payment.dueByContract, basis: 'contract' };
  const invoiced = firstInvoice(payment);
  if (invoiced !== null) return { day: addDays(invoiced, payment.termsDays), basis: 'invoice' };
  const from = forecastFrom(milestone);
  return { day: from === null ? null : addDays(from, payment.termsDays), basis: 'forecast' };
}
