// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the money of a payment is known not to have come: what a person said of it, read from its history.
 *
 * @remarks
 * A payment whose day has passed is only «not confirmed» until somebody says the money has not come; it is a debt from
 * then on, unless a part of it came: what is left is then only asked about. What was said is a line of the history and
 * is kept nowhere else, so the two never differ.
 */
import { lateSince, type DebtChange, type GanttPayment, type GanttPlan } from '@vikha/domain';
import { changeProblem, RefusedError } from './recording.ts';
import type { StoredStep } from './stored.ts';

/** Who said last that the money has not come, and on which day; null when nobody did, or it was taken back. */
export function notComeOf(log: readonly StoredStep[]): NonNullable<GanttPayment['notCome']> | null {
  const last = log.findLast(({ action }) => action === 'payment.notCome' || action === 'payment.unsaid');
  return last?.action === 'payment.notCome' ? { date: last.at.slice(0, 10), by: last.by } : null;
}

/**
 * Check that this may be said of the payment, as the plan shows it today.
 *
 * @throws RefusedError with the reason the window shows.
 */
export function checkSaid(payment: GanttPayment, change: DebtChange, plan: GanttPlan): void {
  const problem = changeProblem(change, new Set(plan.people.map(({ id }) => id)));
  if (problem !== null) throw new RefusedError(problem);
  if (change.action === 'payment.unsaid' && payment.notCome === undefined) {
    throw new RefusedError('Nobody said the money has not come: there is nothing to take back.');
  }
  if (change.action === 'payment.notCome' && lateSince(plan, payment) === null) {
    throw new RefusedError('The money of this payment is not late: its day has not passed, or it came.');
  }
}
