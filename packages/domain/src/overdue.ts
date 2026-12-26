// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a task is overdue, and by which day: the design system's `GanttRules.isOverdue`, for the problem, the filter
 * and the page alike.
 *
 * @remarks
 * A task with no due day of its own goes by its milestone's while that one is open. A sub-task's day is its parent's to
 * answer for, ongoing work has no end, and an invoice is a payment, not work.
 */
import type { GanttItem, IsoDate } from './plan.ts';
import { isLater } from './problem.ts';

/** What of a task the rules read. */
type DueItem = Pick<GanttItem, 'type' | 'cat' | 'due' | 'loe' | 'invoice' | 'parent' | 'epic'> & {
  readonly status: string;
};

/** Finds a task of the plan by its key; undefined for none, or one the plan does not hold. */
type ItemOf<T> = (key: string | null) => T | undefined;

/**
 * The milestone whose day a task goes by when it has none: its own, else its parent's.
 *
 * @remarks
 * Undefined for a milestone itself, and where that milestone is without end, canceled or not in the plan.
 */
export function milestoneOf<T extends DueItem>(item: T, itemOf: ItemOf<T>): T | undefined {
  if (item.type === 'epic') return undefined;
  const milestone = itemOf(item.epic ?? itemOf(item.parent)?.epic ?? null);
  if (milestone === undefined) return undefined;
  return milestone.loe === true || milestone.status === 'Canceled' ? undefined : milestone;
}

/** The day a milestone gives to the work under it that has none of its own; null once it is done, for it has been reached. */
export function milestoneDay(milestone: DueItem | undefined): IsoDate | null {
  return milestone === undefined || milestone.cat === 'done' ? null : milestone.due;
}

/** Whether the item is work held to a day, neither done nor canceled. */
function isExpected({ type, cat, status, ...marks }: DueItem): boolean {
  if (type === 'subtask' || marks.loe === true || marks.invoice === true) return false;
  return status !== 'Canceled' && cat !== 'done';
}

/** The due day that passed with the task neither done nor canceled: its own, else its open milestone's; null when not overdue. */
export function overdueSince<T extends DueItem>(item: T, today: IsoDate, itemOf: ItemOf<T>): IsoDate | null {
  if (!isExpected(item)) return null;
  const due = item.due ?? milestoneDay(milestoneOf(item, itemOf));
  return isLater(today, due) ? due : null;
}

/** Whether the task is overdue on this day, its milestone found among the plan's items. */
export function isOverdue<T extends DueItem>(item: T, today: IsoDate, itemOf: ItemOf<T>): boolean {
  return overdueSince(item, today, itemOf) !== null;
}
