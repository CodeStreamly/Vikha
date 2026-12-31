// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day a payment is expected, the day the page draws its coin on, and whether its money is late.
 *
 * @remarks
 * The design system's `GanttPay.info` (`expected`, `basis`). A prepayment (`before`) and a payment of no milestone
 * are expected on their day by contract. A payment on acceptance (`after`, the default) follows its milestone: its
 * first invoice's day plus its terms once one went out, else a forecast, the milestone's due day (or the day it closed,
 * once done) plus its terms; none when the milestone has neither. The plan holds no client's acceptance yet, so the
 * design system's third basis, the day the client accepted, never applies.
 */
import { addDays } from './days.ts';
import type { GanttFinance, GanttInvoice, GanttItem, GanttPayment, GanttPlan, IsoDate } from './plan.ts';
import { isLater } from './problem.ts';
import { isExpected } from './unsettled.ts';

/** What a payment's expected day is counted from: its contract, its first invoice, or a forecast from its milestone. */
export type DueBasis = 'contract' | 'invoice' | 'forecast';

/** A payment's expected day and what it is counted from; the day is null for a forecast with no day to count from. */
export interface ExpectedDue {
  readonly day: IsoDate | null;
  readonly basis: DueBasis;
}

/** What of a plan's item the expected day reads: its key, and a milestone's state, due day and closing day. */
type DueItem = Pick<GanttItem, 'key' | 'cat' | 'closed' | 'due'>;

/** What of a payment the expected day reads. */
interface DuePayment extends Pick<GanttPayment, 'epic' | 'trigger' | 'dueByContract' | 'termsDays'> {
  readonly invoices: readonly Pick<GanttInvoice, 'date'>[];
}

/** The day a payment's first invoice went out; null before any did. */
function firstInvoice(payment: DuePayment): IsoDate | null {
  const [first = null] = payment.invoices.map(({ date }) => date).sort();
  return first;
}

/** The day a milestone's payment is forecast from: the day it closed once done, else its due day. */
function forecastFrom(milestone: DueItem): IsoDate | null {
  return milestone.cat === 'done' && milestone.closed !== null ? milestone.closed : milestone.due;
}

/**
 * The day a payment is expected, among the plan's items its milestone is found in.
 *
 * @remarks
 * It takes only the fields it reads, so the page passes the design system's wider item and payment as they are.
 */
export function expectedDue(items: readonly DueItem[], payment: DuePayment): ExpectedDue {
  const milestone = items.find(({ key }) => key === payment.epic);
  if (milestone === undefined || payment.trigger === 'before') return { day: payment.dueByContract, basis: 'contract' };
  const invoiced = firstInvoice(payment);
  if (invoiced !== null) return { day: addDays(invoiced, payment.termsDays), basis: 'invoice' };
  const from = forecastFrom(milestone);
  return { day: from === null ? null : addDays(from, payment.termsDays), basis: 'forecast' };
}

/** How much of the payment came, in its own currency. */
export function receivedOf({ received }: Pick<GanttPayment, 'received'>): number {
  return received.reduce((sum, receipt) => sum + receipt.amount, 0);
}

/** Whether enough of the payment came to count as paid; one with no amount never is. */
export function isPaid(
  payment: Pick<GanttPayment, 'amount' | 'received'>,
  { paidShare }: Pick<GanttFinance, 'paidShare'>,
): boolean {
  return payment.amount !== null && receivedOf(payment) / payment.amount >= paidShare;
}

/**
 * The day the payment's money was expected by, once that has passed and it is still out; null while it is not late.
 *
 * @remarks
 * A forecast from its milestone is never late: the day that passed is the milestone's, no debt. Nor is a payment of
 * which the share that counts as paid has come, one that is no money to expect (`isExpected`), or one of a plan that
 * holds no money settings.
 */
export function lateSince({ items, today, finance }: GanttPlan, payment: GanttPayment): IsoDate | null {
  const { day, basis } = expectedDue(items, payment);
  if (finance === undefined || basis === 'forecast' || !isLater(today, day)) return null;
  return isExpected(payment) && !isPaid(payment, finance) ? day : null;
}
