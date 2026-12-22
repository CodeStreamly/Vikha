// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A milestone's earned value in hours on the plan's day: what was planned by it, what is earned, what it took.
 *
 * @remarks
 * The design system's `GanttRules.evm` for a milestone. Each estimate under it counts once, as in the load. Planned: an
 * estimate spread evenly over the working days where the work stands, the whole of it once they have passed or when it
 * stands nowhere. Earned: a fifth once the work has started (its first logged hour, else its status), the whole once it
 * is done. Actual: every hour logged on the milestone's tasks. An index is null until its base is half an hour.
 * The work of a project without end has no schedule to judge, so earned per planned is counted without it.
 */
import { tenth } from './capacity.ts';
import { dayNumber, workingDays } from './days.ts';
import type { GanttItem, GanttPlan } from './plan.ts';
import type { ProblemSettings } from './problemSettings.ts';
import { indexOf, placeOf, type PlanIndex } from './workload.ts';

/** A milestone's hours planned, earned and spent by a day, and what they make: earned per planned, earned per spent. */
export interface EarnedValue {
  readonly planned: number;
  readonly earned: number;
  readonly actual: number;
  readonly spi: number | null;
  readonly cpi: number | null;
}

/** The share of an estimate earned when its work starts. */
const EARNED_AT_START = 0.2;

/** The fewest hours an index is counted from. */
const LEAST_BASE = 0.5;

/** The sum of what each gives, in their order. */
function sumOf<T>(all: readonly T[], hoursOf: (one: T) => number): number {
  return all.reduce((sum, one) => sum + hoursOf(one), 0);
}

/** Earned hours per hour of the base, to a hundredth; null for a base too small to tell. */
function indexFrom(earned: number, base: number): number | null {
  return base >= LEAST_BASE ? Math.round((earned / base) * 100) / 100 : null;
}

/** The hours of an estimate planned by the end of this day. */
function plannedBy(today: number, estimate: number, place: ReturnType<typeof placeOf>): number {
  if (place === null) return estimate;
  const [from, to] = [dayNumber(place[0]), dayNumber(place[1])];
  if (today >= to) return estimate;
  return (estimate * workingDays(from, today)) / Math.max(1, workingDays(from, to));
}

/** Whether the work has begun by this day: by its first hour logged, else by its status. */
function isBegun({ cat, status }: GanttItem, firstLog: string | undefined, today: string): boolean {
  return firstLog === undefined ? cat !== 'todo' || status === 'Blocked' : firstLog <= today;
}

/** The hours of an estimate earned by this day, its first hour logged on `firstLog` (undefined: none was). */
function earnedBy(
  { plan, index }: Read,
  item: GanttItem,
  [estimate, firstLog]: readonly [number, string | undefined],
): number {
  const { today } = plan;
  const doneOn = item.closed ?? placeOf(index, item)?.[1] ?? today;
  if (item.cat === 'done' && doneOn <= today) return estimate;
  return isBegun(item, firstLog, today) ? estimate * EARNED_AT_START : 0;
}

/** The plan with its index, read once for every milestone. */
interface Read {
  readonly plan: GanttPlan;
  readonly index: PlanIndex;
}

/** The earned value of the milestone of a key, these projects run without end; null when nothing under it is estimated. */
export function earnedValueOf(
  plan: GanttPlan,
  ongoing: ProblemSettings['ongoing'],
): (milestone: string) => EarnedValue | null {
  const read: Read = { plan, index: indexOf(plan.items) };
  const today = dayNumber(plan.today);
  return (milestone) => {
    const under = plan.items.filter(
      ({ epic, invoice, status }) => epic === milestone && invoice !== true && status !== 'Canceled',
    );
    const keys = new Set(under.map(({ key }) => key));
    const logs = plan.worklogs.filter(({ key }) => keys.has(key));
    const work = under.flatMap((item) => {
      const estimate = read.index.estimatedBelow.has(item.key) ? 0 : (item.estimate ?? 0);
      return estimate === 0 ? [] : [{ item, estimate }];
    });
    if (work.length === 0) return null;
    const firstLog = (of: string): string | undefined =>
      logs
        .filter(({ key }) => key === of)
        .map(({ date }) => date)
        .sort()[0];
    const plannedIn = (part: typeof work): number =>
      tenth(sumOf(part, ({ item, estimate }) => plannedBy(today, estimate, placeOf(read.index, item))));
    const earnedIn = (part: typeof work): number =>
      tenth(sumOf(part, ({ item, estimate }) => earnedBy(read, item, [estimate, firstLog(item.key)])));
    const dated = work.filter(({ item }) => !ongoing.has(item.project));
    const [planned, earned] = [plannedIn(work), earnedIn(work)];
    const actual = tenth(sumOf(logs, ({ date, hours }) => (date <= plan.today ? hours : 0)));
    return {
      planned,
      earned,
      actual,
      spi: indexFrom(earnedIn(dated), plannedIn(dated)),
      cpi: indexFrom(earned, actual),
    };
  };
}
