// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of the payments: money not come by its day, come in part or not known to have, an invoice task on
 * another day than the money is expected, no invoice task at all, and money received with no rate.
 *
 * @remarks
 * The design system's `GanttPay.warnings`. Its «accepted and not invoiced» needs the client's acceptance, which no plan
 * holds yet. The `source` a problem of money names is the source of payments the workspace trusts, and `upTo` the day
 * that source reaches: both null while the payments are Vikha's own. The two of the invoice task are asked only of a
 * plan whose tasks open in a tracker. A payment with no amount, in question or taken out asks for none of them but the
 * rate of the money that came.
 */
import { dayNumber } from './days.ts';
import { expectedDue, isPaid, lateSince, receivedOf } from './paymentDue.ts';
import type { GanttFinance, GanttPayment, IsoDate } from './plan.ts';
import type { PlanFacts } from './planFacts.ts';
import type { Problem, ProblemRule } from './problem.ts';
import { isExpected } from './unsettled.ts';

/** This payment's problem by this rule, told with these args. */
function told({ id, task, project }: GanttPayment, rule: ProblemRule, args: Problem['args']): Problem {
  const about = task === null ? {} : { key: task };
  return { id: `${rule}:${id}`, rule, msg: rule, payment: id, project, args, ...about };
}

/** How money past its day stands, and the rule that tells it. */
const LATE = { partly: 'payPartly', overdue: 'payOverdue', unconfirmed: 'payUnconfirmed' } as const;

/**
 * How a payment past this day stands: a part of it came, a person said it had not come, or nobody knows.
 *
 * @remarks
 * It is a debt only once a person said, on that day or later, that the money had not come. One of which a part came is
 * no debt whatever was said: what is left is asked about.
 */
function stateOfLate({ notCome }: GanttPayment, day: IsoDate, came: number): keyof typeof LATE {
  if (came > 0) return 'partly';
  return notCome !== undefined && notCome.date >= day ? 'overdue' : 'unconfirmed';
}

/** `payPartly`, `payOverdue` or `payUnconfirmed`: its day has passed and the money, or some of it, is still out. */
function payLate(payment: GanttPayment & { readonly amount: number }, { plan }: PlanFacts): Problem[] {
  const day = lateSince(plan, payment);
  if (day === null) return [];
  const { amount: total, currency } = payment;
  const came = receivedOf(payment);
  const state = stateOfLate(payment, day, came);
  const part = state === 'partly' ? { came, total } : { came: null, total: null };
  const n = dayNumber(plan.today) - dayNumber(day);
  const amount = Math.max(0, total - came);
  return [told(payment, LATE[state], { n, date: day, amount, currency, source: null, state, ...part, upTo: null })];
}

/** Whether a payment's invoice is a task in a tracker, whose day and absence then say something. */
function hasInvoiceTasks({ plan }: PlanFacts): boolean {
  return plan.taskUrlBase !== '';
}

/** `invoiceDate`: its open invoice task is due on another day than the money is expected. */
function invoiceDate(payment: GanttPayment, facts: PlanFacts): Problem[] {
  const task = facts.item(payment.task);
  const due = task?.due ?? null;
  const expected = expectedDue(facts.plan.items, payment).day;
  if (task?.cat === 'done' || due === null || expected === null || due === expected) return [];
  return [told(payment, 'invoiceDate', { due, expected })];
}

/** `noInvoiceTask`: a payment of a milestone has no task to invoice it by. */
function noInvoiceTask(payment: GanttPayment, facts: PlanFacts): Problem[] {
  const milestone = facts.item(payment.epic);
  if (milestone === undefined || facts.item(payment.task) !== undefined) return [];
  return [told(payment, 'noInvoiceTask', { ms: milestone.title })];
}

/** `noRate`: money came in another currency than the reports are in, with no rate of its day, once for each receipt. */
function noRate(payment: GanttPayment, { reporting }: GanttFinance): Problem[] {
  const { id, currency, received } = payment;
  if (currency === reporting) return [];
  return received
    .filter(({ rate }) => !rate)
    .map(({ date, amount }) => ({
      ...told(payment, 'noRate', { date, amount, currency, source: null }),
      id: `noRate:${id}:${date}`,
    }));
}

/** The problems of the payments of the plan; none where it holds no money. */
export function paymentProblems(facts: PlanFacts): Problem[] {
  const { payments = [], finance } = facts.plan;
  if (finance === undefined) return [];
  const unpaid = hasInvoiceTasks(facts) ? [payLate, invoiceDate, noInvoiceTask] : [payLate];
  return payments.flatMap((payment) => {
    const isAsked = isExpected(payment) && !isPaid(payment, finance);
    const ofUnpaid = isAsked ? unpaid.flatMap((rule) => rule(payment, facts)) : [];
    return [...ofUnpaid, ...noRate(payment, finance)];
  });
}
