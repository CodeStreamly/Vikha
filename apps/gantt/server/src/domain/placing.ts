// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The database's payments on the plan: what can be drawn, and what cannot, listed apart and never guessed.
 *
 * @remarks
 * A payment whose project is not in the plan, or that has neither a day by contract nor a milestone of the plan to
 * expect it from, is not on the chart but in `unplaced`, with its reason; one that money came on is drawn on the day it
 * came. A prepayment waits for its day by contract, not its milestone's. A payment of nothing (amount 0) is not shown;
 * one whose amount is not known is. An epic or invoice task the task source does not have is dropped from the payment.
 * Each such case is one line in `gaps`.
 */
import type { GanttItem, GanttPayment, GanttPlan, UnplacedPayment } from '@vikha/domain';
import { notComeOf } from './debts.ts';
import { invoicesShown, receiptShown, stepShown, type StoredPayment } from './stored.ts';
import { amountShown, isMoney } from './storedAmount.ts';

/** The prefix of every note about payments: they go only to one who sees them all (`seen.ts`). */
export const PAYMENTS_NOTE = 'Payments: ';

/** The payments the chart draws, what it cannot place, and why. */
export interface Attached {
  readonly payments: GanttPayment[];
  readonly unplaced: UnplacedPayment[];
  readonly gaps: string[];
}

/** What of a payment is not settled, each only when it is so. */
function unsettledOf({ question, out }: StoredPayment): Pick<GanttPayment, 'question' | 'out'> {
  return { ...(question === undefined ? {} : { question }), ...(out === undefined ? {} : { out }) };
}

/** A stored payment as the chart draws it: the epic and invoice task only when the task source has them. */
export function shown(p: StoredPayment, byKey: ReadonlyMap<string, GanttItem>): GanttPayment {
  const out: GanttPayment = {
    id: p.id,
    project: p.project ?? '',
    title: p.title,
    epic: p.epic !== null && byKey.has(p.epic) ? p.epic : null,
    task: p.task !== null && byKey.has(p.task) ? p.task : null,
    ...amountShown(p.amount),
    dueByContract: p.dueByContract,
    termsDays: p.termsDays,
    trigger: p.trigger,
    invoices: invoicesShown(p.invoices),
    received: p.received.map(receiptShown),
    ...unsettledOf(p),
  };
  const notCome = notComeOf(p.log);
  if (notCome !== null) out.notCome = notCome;
  if (p.log.length > 0) out.log = p.log.map(stepShown);
  return out;
}

/**
 * Why the chart cannot draw the payment: no project of these, or nothing that says its day; null when it can.
 *
 * @knownIssue defect - one of a milestone with no due day is taken as placed, though it has no day of its own: it is in
 * no month and not among those with no day (#792)
 */
export function whyUnplaced(
  p: StoredPayment,
  projects: ReadonlySet<string>,
  byKey: ReadonlyMap<string, GanttItem>,
): UnplacedPayment['reason'] | null {
  if (p.project === null || !projects.has(p.project)) return 'noProject';
  const isOfMilestone = p.trigger === 'after' && p.epic !== null && byKey.has(p.epic);
  return p.dueByContract !== null || isOfMilestone || p.received.length > 0 ? null : 'noDate';
}

/** A payment the chart cannot place, with its reason. */
function unplacedOf(p: StoredPayment, reason: UnplacedPayment['reason']): UnplacedPayment {
  return {
    id: p.id,
    label: p.label,
    title: p.title,
    ...amountShown(p.amount),
    dueByContract: p.dueByContract,
    received: p.received.map(receiptShown),
    reason,
    ...unsettledOf(p),
    ...(p.project !== null && reason === 'noDate' ? { project: p.project } : {}),
    ...(p.log.length > 0 ? { log: p.log.map(stepShown) } : {}),
  };
}

/** The database's payments on the plan; what cannot be placed is listed, never guessed. */
export function place(stored: readonly StoredPayment[], plan: GanttPlan): Attached {
  const byKey = new Map(plan.items.map((item) => [item.key, item]));
  const projects = new Set(plan.projects.map((project) => project.id));
  const got: Attached = { payments: [], unplaced: [], gaps: [] };
  for (const p of stored) {
    if (isMoney(p.amount) && p.amount.minor <= 0) {
      got.gaps.push(`${p.id}: nothing to receive (amount 0 or less); not shown`);
      continue;
    }
    const reason = whyUnplaced(p, projects, byKey);
    if (reason !== null) {
      const why = reason === 'noDate' ? 'no date' : `no project of the plan for «${p.label}»`;
      got.gaps.push(`${p.id}: ${why}; listed as not on the chart`);
      got.unplaced.push(unplacedOf(p, reason));
      continue;
    }
    const missing = [p.epic, p.task].filter((key): key is string => key !== null && key !== '' && !byKey.has(key));
    got.gaps.push(...missing.map((key) => `${p.id}: ${key} is not among the tasks`));
    got.payments.push(shown(p, byKey));
  }
  return got;
}
