// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The database's payments on the plan: what can be drawn, and what cannot, listed apart and never guessed.
 *
 * @remarks
 * A payment whose project is not in the plan, or that has neither a day by contract nor a milestone of the plan to
 * expect it from, is not on the chart but in `unplaced`, with its reason. A payment of nothing (amount 0) is not shown. An epic or invoice task the task source does not have is dropped from
 * the payment. Each such case is one line in `gaps`.
 */
import {
  major,
  type GanttFinance,
  type GanttItem,
  type GanttPayment,
  type GanttPlan,
  type UnplacedPayment,
} from '@vikha/domain';
import { notComeOf } from './debts.ts';
import { invoicesShown, receiptShown, stepShown, type StoredFinance, type StoredPayment } from './stored.ts';

/** The prefix of every note about payments: they go only to one who sees them all (`seen.ts`). */
export const PAYMENTS_NOTE = 'Payments: ';

/** The payments the chart draws, its money settings, what it cannot place, and why. */
export interface Attached {
  readonly payments: GanttPayment[];
  readonly finance: GanttFinance;
  readonly unplaced: UnplacedPayment[];
  readonly gaps: string[];
}

/** A stored payment as the chart draws it: the epic and invoice task only when the task source has them. */
export function shown(p: StoredPayment, byKey: ReadonlyMap<string, GanttItem>): GanttPayment {
  const out: GanttPayment = {
    id: p.id,
    project: p.project ?? '',
    title: p.title,
    epic: p.epic !== null && byKey.has(p.epic) ? p.epic : null,
    task: p.task !== null && byKey.has(p.task) ? p.task : null,
    amount: major(p.amount),
    currency: p.amount.currency,
    dueByContract: p.dueByContract,
    termsDays: p.termsDays,
    trigger: p.trigger,
    invoices: invoicesShown(p.invoices),
    received: p.received.map(receiptShown),
  };
  const notCome = notComeOf(p.log);
  if (notCome !== null) out.notCome = notCome;
  if (p.log.length > 0) out.log = p.log.map(stepShown);
  return out;
}

/**
 * Why the chart cannot draw the payment: no project of these, or no day and no milestone; null when it can.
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
  return p.dueByContract !== null || (p.epic !== null && byKey.has(p.epic)) ? null : 'noDate';
}

/** A payment the chart cannot place, with its reason. */
function unplacedOf(p: StoredPayment, reason: UnplacedPayment['reason']): UnplacedPayment {
  return {
    id: p.id,
    label: p.label,
    title: p.title,
    amount: major(p.amount),
    currency: p.amount.currency,
    dueByContract: p.dueByContract,
    received: p.received.map(receiptShown),
    reason,
    ...(p.project !== null && reason === 'noDate' ? { project: p.project } : {}),
    ...(p.log.length > 0 ? { log: p.log.map(stepShown) } : {}),
  };
}

/** The database's payments on the plan; what cannot be placed is listed, never guessed. */
export function place(stored: readonly StoredPayment[], finance: StoredFinance, plan: GanttPlan): Attached {
  const byKey = new Map(plan.items.map((item) => [item.key, item]));
  const projects = new Set(plan.projects.map((project) => project.id));
  const got: Attached = {
    payments: [],
    finance: { reporting: finance.reporting, rates: { ...finance.rates }, paidShare: finance.paidShare },
    unplaced: [],
    gaps: [],
  };
  for (const p of stored) {
    if (p.amount.minor <= 0) {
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
