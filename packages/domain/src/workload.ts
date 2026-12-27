// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The work a person's load counts: each open, estimated item assigned to them, its remaining hours spread evenly over
 * the days that person works where it stands.
 *
 * @remarks
 * The design system's `GanttRules.placeOf` and the planned half of `weeklyLoad`. An item stands on its own days, else
 * a sub-task on its parent's, else on its milestone's unless the milestone runs without end (level of effort). A
 * parent's own estimate counts only when none of its children carries one, so no hour counts twice.
 */
import { countDays, dayNumber, isWeekday } from './days.ts';
import type { GanttItem, IsoDate } from './plan.ts';

/** What of a plan's item the load reads. */
export type WorkItem = Pick<
  GanttItem,
  'key' | 'type' | 'parent' | 'epic' | 'start' | 'due' | 'cat' | 'assignee' | 'estimate' | 'spent' | 'loe' | 'invoice'
> & { readonly status: string };

/** Hours spread evenly over the days of a span of day numbers they fall on, both ends included. */
interface Spread {
  readonly from: number;
  readonly to: number;
  readonly perDay: number;
  /** Whether hours fall on a day of the span. */
  readonly isOn: (day: number) => boolean;
}

/** The plan's items by key, and the keys of the items a child of which carries an estimate. */
export interface PlanIndex {
  readonly byKey: ReadonlyMap<string, WorkItem>;
  readonly estimatedBelow: ReadonlySet<string>;
}

/** Days of the week after its Monday: a week runs from Monday to Monday + 6. */
const WEEK_AFTER_MONDAY = 6;

/** The days an item has of its own, both set; null when there is no item or one of its days is missing. */
function ownDays(item: WorkItem | undefined): readonly [IsoDate, IsoDate] | null {
  if (item === undefined || item.start === null || item.due === null) return null;
  return [item.start, item.due];
}

/** Where a piece of work stands: its own days, else a sub-task's parent's, else its milestone's unless that runs without end. */
export function placeOf(index: PlanIndex, item: WorkItem): readonly [IsoDate, IsoDate] | null {
  const own = ownDays(item);
  if (own !== null) return own;
  const parent = item.type === 'subtask' && item.parent !== null ? ownDays(index.byKey.get(item.parent)) : null;
  if (parent !== null) return parent;
  const milestone = item.epic === null ? undefined : index.byKey.get(item.epic);
  return milestone?.loe === true ? null : ownDays(milestone);
}

/** Open work: not a milestone, not an invoice, not done or canceled. */
function isWork(item: WorkItem): boolean {
  return item.type !== 'epic' && item.invoice !== true && item.cat !== 'done' && item.status !== 'Canceled';
}

/** The plan's index, built once for every person read. */
export function indexOf(items: readonly WorkItem[]): PlanIndex {
  const parents = items.filter((item) => Boolean(item.estimate)).map((item) => item.parent);
  return {
    byKey: new Map(items.map((item) => [item.key, item])),
    estimatedBelow: new Set(parents.filter((parent) => parent !== null)),
  };
}

/** Whether an item counts in this person's load: open work of theirs with no estimated child. */
function counts(index: PlanIndex, item: WorkItem, person: string): boolean {
  return isWork(item) && item.assignee === person && !index.estimatedBelow.has(item.key);
}

/**
 * A piece of work's remaining hours spread over the days its person works where it stands (`isWorked`), over the
 * weekdays there when they work on none; none when it stands nowhere or has no estimate.
 *
 * @remarks
 * A span of weekend days only that nobody works has no day to spread over: its hours are infinite per day but fall on
 * none.
 *
 * @knownIssue defect - the hours left are laid over the days already gone too, so those of a late task are in no week
 * from today on (#790)
 */
function spreadOf(index: PlanIndex, item: WorkItem, isWorked: (day: number) => boolean): Spread[] {
  const place = placeOf(index, item);
  if (place === null || !item.estimate) return [];
  const [from, to] = [dayNumber(place[0]), dayNumber(place[1])];
  const left = Math.max(0, item.estimate - (item.spent ?? 0));
  const isOn = countDays(from, to, isWorked) > 0 ? isWorked : isWeekday;
  return [{ from, to, perDay: left / countDays(from, to, isOn), isOn }];
}

/**
 * The work counted in each person's load, by a person's id and the days they work: read once per plan.
 *
 * @remarks
 * In the plan's order, so the hours of a week add up in the order the chart adds them.
 */
export function workOf(items: readonly WorkItem[]): (person: string, isWorked: (day: number) => boolean) => Spread[] {
  const index = indexOf(items);
  return (person, isWorked) =>
    items.filter((item) => counts(index, item, person)).flatMap((item) => spreadOf(index, item, isWorked));
}

/** The hours planned in the week from this Monday's day number, summed work by work and day by day. */
export function plannedIn(spreads: readonly Spread[], monday: number): number {
  let planned = 0;
  for (const { from, to, perDay, isOn } of spreads) {
    const last = Math.min(to, monday + WEEK_AFTER_MONDAY);
    for (let day = Math.max(from, monday); day <= last; day++) if (isOn(day)) planned += perDay;
  }
  return planned;
}

/** Who open work is assigned to: the ids of people, and null for work assigned to nobody. */
export function assignedPeople(items: readonly WorkItem[]): ReadonlySet<string | null> {
  return new Set(items.filter(isWork).map((item) => item.assignee));
}
