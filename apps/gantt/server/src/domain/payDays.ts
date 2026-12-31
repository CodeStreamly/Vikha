// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The payments told by their day alone: who sees a milestone's acceptance and not the project's payments is told which
 * money it releases and when that is expected, so that they know what waits for them.
 *
 * @remarks
 * Only while the payment is not paid and not taken out. Its amount is said to be closed; that there is none, and why,
 * is told, and that it is in question since a day, but not what it depends on nor who said so. What came, what was
 * invoiced and the history are not told. A client's own people are told nothing: what is opened to them is the work.
 *
 * @security one without the payments of a project - no amount, name of a person or word of a reason goes with a day
 */
import { isPaid, type GanttFinance, type GanttPayment, type GanttPlan, type PayDay } from '@vikha/domain';
import type { Rights } from './rights.ts';

/** The day of the payment as it is told, on its milestone. */
function dayOf(payment: GanttPayment, epic: string): PayDay {
  const { id, project, title, amount, currency, dueByContract, termsDays, question = null } = payment;
  const { amountWhy = null, awaitedSince = null } = payment;
  return {
    ...{ id, project, epic, task: null, trigger: 'after', title, currency, dueByContract, termsDays },
    ...{ amount: amount === null ? null : 0, closed: true, amountWhy, awaitedSince },
    question: question === null ? null : { on: null, by: null, at: question.at },
    ...{ invoices: [], received: [] },
  };
}

/** Whether a milestone's acceptance releases money that is still to come by this payment. */
function isReleased({ trigger, out = null, ...payment }: GanttPayment, finance: GanttFinance): boolean {
  return trigger !== 'before' && out === null && !isPaid(payment, finance);
}

/** The days somebody with these rights is told of `whole`'s payments, on the milestones they are sent; nothing when there are none. */
export function payDaysSeen(whole: GanttPlan, sent: ReadonlySet<string>, rights: Rights): Pick<GanttPlan, 'payDays'> {
  const { payments = [], payDays = [], finance } = whole;
  const isTold = ({ project }: Pick<PayDay, 'project'>): boolean =>
    rights.may('acceptance', 'see', project) && !rights.may('payments', 'see', project);
  const days = payments.filter(isTold).flatMap((payment) => {
    const { epic } = payment;
    const isOpen = epic !== null && sent.has(epic) && finance !== undefined && isReleased(payment, finance);
    return isOpen ? [dayOf(payment, epic)] : [];
  });
  const told = [...payDays.filter(isTold), ...days];
  return told.length === 0 ? {} : { payDays: told };
}
