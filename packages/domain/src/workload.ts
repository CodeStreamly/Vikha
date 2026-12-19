// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The work a person's load counts: each open, estimated item assigned to them, its remaining hours spread evenly over
 * the working days where it stands.
 *
 * @remarks
 * The design system's `GanttRules.placeOf` and the planned half of `weeklyLoad`. An item stands on its own days, else
 * a sub-task on its parent's, else on its milestone's unless the milestone runs without end (level of effort). A
 * parent's own estimate counts only when none of its children carries one, so no hour counts twice.
 */
import { dayNumber, isWeekend, workingDays } from './days.ts';
import type { GanttItem, GanttPlan, IsoDate } from './plan.ts';

/** Hours spread evenly over the working days of a span of day numbers, both ends included. */
interface Spread {
  readonly from: number;
  readonly to: number;
  readonly perDay: number;
}

/** The plan's items by key, and the keys of the items a child of which carries an estimate. */
interface PlanIndex {
  readonly byKey: ReadonlyMap<string, GanttItem>;
  readonly estimatedBelow: ReadonlySet<string>;
}

/** Days of the week after its Monday: a week runs from Monday to Monday + 6. */
const WEEK_AFTER_MONDAY = 6;

/** The days an item has of its own, both set; null when there is no item or one of its days is missing. */
function ownDays(item: GanttItem | undefined): readonly [IsoDate, IsoDate] | null {
  if (item === undefined || item.start === null || item.due === null) return null;
  return [item.start, item.due];
}

/** Where a piece of work stands: its own days, else a sub-task's parent's, else its milestone's unless that runs without end. */
function placeOf(index: PlanIndex, item: GanttItem): readonly [IsoDate, IsoDate] | null {
  const own = ownDays(item);
  if (own !== null) return own;
  const parent = item.type === 'subtask' && item.parent !== null ? ownDays(index.byKey.get(item.parent)) : null;
  if (parent !== null) return parent;
  const milestone = item.epic === null ? undefined : index.byKey.get(item.epic);
  return milestone?.loe === true ? null : ownDays(milestone);
}

/** Open work: not a milestone, not an invoice, not done or canceled. */
function isWork(item: GanttItem): boolean {
  return item.type !== 'epic' && item.invoice !== true && item.cat !== 'done' && item.status !== 'Canceled';
}

/** The plan's index, built once for every person read. */
function indexOf(plan: GanttPlan): PlanIndex {
  const parents = plan.items.filter((item) => Boolean(item.estimate)).map((item) => item.parent);
  return {
    byKey: new Map(plan.items.map((item) => [item.key, item])),
    estimatedBelow: new Set(parents.filter((parent) => parent !== null)),
  };
}

/** Whether an item counts in this person's load: open work of theirs with no estimated child. */
function counts(index: PlanIndex, item: GanttItem, person: string): boolean {
  return isWork(item) && item.assignee === person && !index.estimatedBelow.has(item.key);
}

/**
 * A piece of work's remaining hours spread over the working days where it stands; none when it stands nowhere or has
 * no estimate.
 *
 * @remarks
 * A span of weekend days only has no working day to spread over: its hours are infinite per day but fall on none.
 */
function spreadOf(index: PlanIndex, item: GanttItem): Spread[] {
  const place = placeOf(index, item);
  if (place === null || !item.estimate) return [];
  const [from, to] = [dayNumber(place[0]), dayNumber(place[1])];
  const left = Math.max(0, item.estimate - (item.spent ?? 0));
  return [{ from, to, perDay: left / workingDays(from, to) }];
}

/**
 * The work counted in each person's load, by a person's id: read once per plan.
 *
 * @remarks
 * In the plan's order, so the hours of a week add up in the order the chart adds them.
 */
export function workOf(plan: GanttPlan): (person: string) => Spread[] {
  const index = indexOf(plan);
  return (person) => plan.items.filter((item) => counts(index, item, person)).flatMap((item) => spreadOf(index, item));
}

/** The hours planned in the week from this Monday's day number, summed work by work and day by day. */
export function plannedIn(spreads: readonly Spread[], monday: number): number {
  let planned = 0;
  for (const { from, to, perDay } of spreads) {
    const last = Math.min(to, monday + WEEK_AFTER_MONDAY);
    for (let day = Math.max(from, monday); day <= last; day++) if (!isWeekend(day)) planned += perDay;
  }
  return planned;
}

/** Who open work is assigned to: the ids of people, and null for work assigned to nobody. */
export function assignedPeople(plan: GanttPlan): ReadonlySet<string | null> {
  return new Set(plan.items.filter(isWork).map((item) => item.assignee));
}
