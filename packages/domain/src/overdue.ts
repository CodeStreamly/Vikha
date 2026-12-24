// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a task is overdue: the design system's `GanttRules.isOverdue`, for the problem and for the page alike.
 *
 * @remarks
 * A sub-task's day is its parent's to answer for, ongoing work has no end, and an invoice is a payment, not work.
 */
import type { GanttItem, IsoDate } from './plan.ts';
import { isLater } from './problem.ts';

/** What of a task the rule reads. */
type DueItem = Pick<GanttItem, 'type' | 'cat' | 'due' | 'loe' | 'invoice'> & { readonly status: string };

/** Whether the task's due day has passed on this day while it is neither done nor canceled; one with no due day never is. */
export function isOverdue<T extends DueItem>(item: T, today: IsoDate): item is T & { readonly due: IsoDate } {
  const { type, cat, due, status, ...marks } = item;
  if (type === 'subtask' || marks.loe === true || marks.invoice === true) return false;
  return status !== 'Canceled' && cat !== 'done' && isLater(today, due);
}
