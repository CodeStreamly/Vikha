// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of the payments: overdue, an invoice task on another day than the money is expected, no invoice task at
 * all, and money received with no rate.
 *
 * @remarks
 * The design system's `GanttPay.warnings`. Its «accepted and not invoiced» needs the client's acceptance, which no plan
 * holds yet. A payment forecast from its milestone is never overdue: the day that passed is the milestone's, no debt.
 */
import { dayNumber } from './days.ts';
import { expectedDue } from './paymentDue.ts';
import type { GanttFinance, GanttPayment } from './plan.ts';
import type { PlanFacts } from './planFacts.ts';
import { isLater, type Problem, type ProblemRule } from './problem.ts';

/** This payment's problem by this rule, told with these args. */
function told({ id, task, project }: GanttPayment, rule: ProblemRule, args: Problem['args']): Problem {
  const about = task === null ? {} : { key: task };
  return { id: `${rule}:${id}`, rule, msg: rule, payment: id, project, args, ...about };
}

/** Whether enough of the payment came to count as paid. */
function isPaid({ amount, received }: GanttPayment, { paidShare }: GanttFinance): boolean {
  return received.reduce((sum, receipt) => sum + receipt.amount, 0) / amount >= paidShare;
}

/** `payOverdue`: the day it was expected has passed and it is not paid, nor its invoice task done. */
function payOverdue(payment: GanttPayment, facts: PlanFacts, finance: GanttFinance): Problem[] {
  const { day, basis } = expectedDue(facts.plan.items, payment);
  const { today } = facts.plan;
  if (day === null || basis === 'forecast' || !isLater(today, day)) return [];
  if (isPaid(payment, finance) || facts.item(payment.task)?.status === 'Done') return [];
  return [told(payment, 'payOverdue', { n: dayNumber(today) - dayNumber(day), date: day })];
}

/** `invoiceDate`: its invoice task is due on another day than the money is expected. */
function invoiceDate(payment: GanttPayment, facts: PlanFacts): Problem[] {
  const due = facts.item(payment.task)?.due ?? null;
  const expected = expectedDue(facts.plan.items, payment).day;
  if (due === null || expected === null || due === expected) return [];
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
      ...told(payment, 'noRate', { date, amount, currency }),
      id: `noRate:${id}:${date}`,
    }));
}

/** The problems of the payments of the plan; none where it holds no money. */
export function paymentProblems(facts: PlanFacts): Problem[] {
  const { payments = [], finance } = facts.plan;
  if (finance === undefined) return [];
  return payments.flatMap((payment) => [
    ...payOverdue(payment, facts, finance),
    ...invoiceDate(payment, facts),
    ...noInvoiceTask(payment, facts),
    ...noRate(payment, finance),
  ]);
}
