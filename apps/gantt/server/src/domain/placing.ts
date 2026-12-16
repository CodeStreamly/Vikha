// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The database's payments on the plan: what can be drawn, and what cannot, listed apart and never guessed.
 *
 * @remarks
 * A payment whose project is not in the plan, or that has no date at all, is not on the chart but in `unplaced`, with
 * its reason. A payment of nothing (amount 0) is not shown. An epic or invoice task the task source does not have is dropped from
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
import { invoiceShown, receiptShown, type StoredFinance, type StoredPayment } from './stored.ts';

/** The payments the chart draws, its money settings, what it cannot place, and why. */
export interface Attached {
  readonly payments: GanttPayment[];
  readonly finance: GanttFinance;
  readonly unplaced: UnplacedPayment[];
  readonly gaps: string[];
}

/** A stored payment as the chart draws it: the epic and invoice task only when the task source has them. */
export function shown(p: StoredPayment, due: string, byKey: ReadonlyMap<string, GanttItem>): GanttPayment {
  const out: GanttPayment = {
    id: p.id,
    project: p.project ?? '',
    title: p.title,
    epic: p.epic !== null && byKey.has(p.epic) ? p.epic : null,
    task: p.task !== null && byKey.has(p.task) ? p.task : null,
    amount: major(p.amount),
    currency: p.amount.currency,
    dueByContract: due,
    termsDays: p.termsDays,
    trigger: p.trigger,
    invoices: p.invoices.map(invoiceShown),
    received: p.received.map(receiptShown),
  };
  if (p.log.length > 0) out.log = [...p.log];
  return out;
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
  };
}

/** Why a payment cannot be drawn: no project of the plan, or no date; null when it can. */
function whyUnplaced(p: StoredPayment, projects: ReadonlySet<string>): UnplacedPayment['reason'] | null {
  if (p.project === null || !projects.has(p.project)) return 'noProject';
  return p.dueByContract === null ? 'noDate' : null;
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
    const due = p.dueByContract;
    const reason = whyUnplaced(p, projects);
    if (reason !== null || due === null) {
      const why = reason === 'noProject' ? `no project of the plan for «${p.label}»` : 'no date';
      got.gaps.push(`${p.id}: ${why}; listed as not on the chart`);
      got.unplaced.push(unplacedOf(p, reason ?? 'noDate'));
      continue;
    }
    const missing = [p.epic, p.task].filter((key): key is string => key !== null && key !== '' && !byKey.has(key));
    got.gaps.push(...missing.map((key) => `${p.id}: ${key} is not among the tasks`));
    got.payments.push(shown(p, due, byKey));
  }
  return got;
}
