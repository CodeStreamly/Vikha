// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What our database keeps of a plan put into it: the payments, the procurements and what was decided about its problems. */
import type { GanttPlan } from '@vikha/domain';
import { PAYMENTS_NOTE, place } from '../domain/placing.ts';
import type { Built } from '../domain/seen.ts';
import { costShown, paymentMoved } from '../domain/stored.ts';
import type { DecisionsStore } from './decisionPorts.ts';
import type { CostsStore, PaymentsStore } from './ports.ts';

/** Where the records are read. */
export interface RecordSources {
  readonly payments: PaymentsStore;
  readonly costs?: CostsStore | null;
  /** What was decided about the problems; without it every problem found is listed. */
  readonly decisions?: DecisionsStore | null;
}

/** The project of the plan a record kept under this one is of now. */
type ProjectNow = (kept: string | null) => string | null;

/** What was decided about the plan's problems, each about the project as it is now; nothing without a store. */
async function decidedIn(
  { decisions }: RecordSources,
  now: ProjectNow,
): Promise<Pick<GanttPlan, 'checks' | 'dismissed' | 'marks'>> {
  if (!decisions) return {};
  const { checks, dismissed, marks } = await decisions.all();
  return {
    checks: checks.map((check) => ({ ...check, project: now(check.project) })),
    dismissed: dismissed.map((problem) => ({ ...problem, project: now(problem.project) })),
    marks,
  };
}

/** The built plan with the records as they are kept now, in place of those it held, and the notes about its payments. */
export async function withRecords(built: GanttPlan, sources: RecordSources, now: ProjectNow): Promise<Built> {
  const { costs: store, payments } = sources;
  const plan: GanttPlan = { ...built, ...(await decidedIn(sources, now)) };
  delete plan.costs;
  delete plan.payments;
  delete plan.unplaced;
  delete plan.finance;
  delete plan.paymentsAsOf;
  if (store) plan.costs = (await store.all()).map((cost) => costShown({ ...cost, project: now(cost.project) }));
  const finance = await payments.finance();
  if (finance === null) return { plan, notes: [`${PAYMENTS_NOTE}none imported yet; the chart shows no payments`] };
  const stored = (await payments.all()).map((payment) => paymentMoved(payment, now));
  const got = place(stored, finance, plan);
  const told = new Set([...got.payments, ...got.unplaced].map(({ id }) => id));
  const logs = stored.flatMap(({ id, log }) => (told.has(id) ? log : []));
  const stamps = [finance.since, ...logs.map(({ at }) => at)];
  const asOf = stamps.reduce((a, b) => (b > a ? b : a));
  const withPayments: GanttPlan = { ...plan, payments: got.payments, finance: got.finance, paymentsAsOf: asOf };
  if (got.unplaced.length > 0) withPayments.unplaced = got.unplaced;
  return { plan: withPayments, notes: got.gaps.map((gap) => `${PAYMENTS_NOTE}${gap}`) };
}
