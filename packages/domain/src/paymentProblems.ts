// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of the payments: money not come by its day or not known to have, an invoice task on another day than the
 * money is expected, no invoice task at all, and money received with no rate.
 *
 * @remarks
 * The design system's `GanttPay.warnings`. Its «accepted and not invoiced» needs the client's acceptance, which no plan
 * holds yet. The `source` a problem of money names is the source of payments the workspace trusts, null while it is Vikha's own.
 */
import { dayNumber } from './days.ts';
import { expectedDue, lateSince, receivedOf } from './paymentDue.ts';
import type { GanttFinance, GanttPayment } from './plan.ts';
import type { PlanFacts } from './planFacts.ts';
import type { Problem, ProblemRule } from './problem.ts';

/** This payment's problem by this rule, told with these args. */
function told({ id, task, project }: GanttPayment, rule: ProblemRule, args: Problem['args']): Problem {
  const about = task === null ? {} : { key: task };
  return { id: `${rule}:${id}`, rule, msg: rule, payment: id, project, args, ...about };
}

/** Whether enough of the payment came to count as paid. */
function isPaid(payment: GanttPayment, { paidShare }: GanttFinance): boolean {
  return receivedOf(payment) / payment.amount >= paidShare;
}

/**
 * `payOverdue` or `payUnconfirmed`: its day has passed and the money is still out, known not to have come or not known.
 *
 * @remarks
 * It is a debt only once a person said, on that day or later, that the money had not come: until then nobody knows.
 */
function payLate(payment: GanttPayment, { plan }: PlanFacts): Problem[] {
  const day = lateSince(plan, payment);
  if (day === null) return [];
  const { notCome, currency } = payment;
  const rule = notCome !== undefined && notCome.date >= day ? 'payOverdue' : 'payUnconfirmed';
  const amount = Math.max(0, payment.amount - receivedOf(payment));
  const n = dayNumber(plan.today) - dayNumber(day);
  return [told(payment, rule, { n, date: day, amount, currency, source: null })];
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
  return payments.flatMap((payment) => {
    const isOut = !isPaid(payment, finance);
    const ofUnpaid = isOut ? [payLate, invoiceDate, noInvoiceTask].flatMap((rule) => rule(payment, facts)) : [];
    return [...ofUnpaid, ...noRate(payment, finance)];
  });
}
