// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The plan's own dates, counted from the records it holds: where its history starts, when its payments last changed. */
import type { GanttItem, GanttPayment, GanttPlan } from '@vikha/domain';
import { day } from './days.ts';

/** The first day a task was created or a date of it was changed; today when no day is known. */
export function historyStartOf(items: readonly GanttItem[], today: string): string {
  const days = items.flatMap(({ created, history }) => [created, ...history.map(({ at }) => day(at))]);
  const [first = today] = days.filter((day) => day !== null).sort();
  return first;
}

/** When these payments last changed, as the plan carries it; nothing when none of them did. */
export function paymentsChanged(payments: readonly GanttPayment[]): Pick<GanttPlan, 'paymentsAsOf'> {
  const [last] = payments
    .flatMap(({ log }) => (log ?? []).map(({ at }) => at))
    .sort()
    .reverse();
  return last === undefined ? {} : { paymentsAsOf: last };
}
