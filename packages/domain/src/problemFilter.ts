// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of a plan's problems a filter keeps: a task's and a payment's go with it.
 *
 * @remarks
 * The problems are found in the whole plan first, so a filter never makes one or hides why it is there. A problem of
 * neither is judged as any record (`planFilter.ts`): a person's week over the norm has a person and seven days, and is
 * of no project; a project's has the project alone.
 */
import { isoDay } from './days.ts';
import type { GanttPlan, IsoDate } from './plan.ts';
import { keeperOf, type PlanFilter } from './planFilter.ts';
import type { Problem } from './problem.ts';

/** Days of a week after its Monday. */
const AFTER_MONDAY = 6;

/** The problems this filter, asked on this day, keeps beside the plan it left. */
export function keptProblems(
  problems: readonly Problem[],
  kept: GanttPlan,
  [filter, today]: readonly [PlanFilter, IsoDate],
): Problem[] {
  const isKept = keeperOf(filter, { items: kept.items, today });
  const keys = new Set(kept.items.map(({ key }) => key));
  const payments = new Set(kept.payments?.map(({ id }) => id));
  return problems.filter(({ key, payment, project = null, person = null, monday }) => {
    if (payment !== undefined) return payments.has(payment);
    if (key !== undefined) return keys.has(key);
    const week = monday === undefined ? [] : [[isoDay(monday), isoDay(monday + AFTER_MONDAY)] as const];
    return isKept({ project, person, days: week, item: null });
  });
}
