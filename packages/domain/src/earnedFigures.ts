// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Everything earned value tells of a scope: its value on the plan's day, its budget, how far off it is, the forecast at
 * this pace, the curve week by week and the milestones the curve meets.
 *
 * @remarks
 * The rest of the design system's `GanttRules.evm`, all in hours. The company's milestones and a task's are not told:
 * dozens of marks say nothing, and a task has none.
 */
import { tenth } from './capacity.ts';
import { dayNumber, mondayOf } from './days.ts';
import { valueBy, type EarnedValue } from './earnedValue.ts';
import {
  earnedBy,
  earnedWorkOf,
  plannedBy,
  spentBy,
  type EarnedWork,
  type Ongoing,
  type ValuePlan,
  type ValueScope,
} from './earnedWork.ts';

/** A week of the curve, by its Monday's day number: what was planned, earned and spent by its end. */
interface CurveWeek {
  readonly monday: number;
  readonly planned: number;
  /** Up to the plan's day; null for a week ahead of it. */
  readonly earned: number | null;
  readonly actual: number | null;
}

/** A milestone of the scope with a due day, as a day number. */
interface DueMilestone {
  readonly key: string;
  readonly title: string;
  readonly due: number;
  readonly isLate: boolean;
}

/** What earned value tells of a scope, in hours. */
export interface EarnedFigures extends EarnedValue {
  /** Whether all its work is of projects run without end: no schedule to judge. */
  readonly isOngoing: boolean;
  /** Every estimate, each counted once. */
  readonly budget: number;
  /** Earned less planned, of the work with a schedule; null when none has one. */
  readonly ahead: number | null;
  /** Earned less spent. */
  readonly saved: number;
  /** The hours all of it takes at this pace; null with no pace to tell by. */
  readonly forecast: number | null;
  /** The hours still to spend by the forecast, never below none. */
  readonly toSpend: number | null;
  /** The budget less the forecast: below none is over it. */
  readonly spare: number | null;
  /** Earned of the budget, in whole per cent. */
  readonly donePercent: number;
  readonly curve: readonly CurveWeek[];
  readonly milestones: readonly DueMilestone[];
}

/** Days in a week. */
const WEEK = 7;

/** The curve from the week the work or its hours begin to the week it ends, this one at the earliest; none with neither. */
function curveOf({ pieces, logs }: EarnedWork, today: number): CurveWeek[] {
  const placed = pieces.filter(({ isPlaced }) => isPlaced);
  const days = [...placed.map(({ from }) => from), ...logs.map(({ day }) => day)];
  const [first] = days.sort((one, other) => one - other);
  if (first === undefined) return [];
  const last = Math.max(today, ...placed.map(({ to }) => to));
  const weeks: CurveWeek[] = [];
  for (let monday = mondayOf(first); monday <= last + WEEK - 1; monday += WEEK) {
    const end = monday + WEEK - 1;
    const by = Math.min(end, today);
    const [earned, actual] = monday <= today ? [earnedBy(pieces, by), spentBy(logs, by)] : [null, null];
    weeks.push({ monday, planned: plannedBy(pieces, end), earned, actual });
  }
  return weeks;
}

/** The milestones with a due day the scope names, by that day. */
function milestonesOf({ items }: ValuePlan, scope: ValueScope, today: number): DueMilestone[] {
  const isNamed = ({ key, project }: ValuePlan['items'][number]): boolean =>
    'milestone' in scope ? key === scope.milestone : 'projects' in scope && scope.projects.some((id) => id === project);
  return items
    .flatMap((item) => {
      const { key, title, type, due, status, cat } = item;
      if (type !== 'epic' || item.loe === true || due === null || status === 'Canceled' || !isNamed(item)) return [];
      return [{ key, title, due: dayNumber(due), isLate: dayNumber(due) < today && cat !== 'done' }];
    })
    .sort((one, other) => one.due - other.due);
}

/** Where the work is heading at the pace of this value, spending as it has. */
function forecastOf(
  budget: number,
  { cpi, actual }: EarnedValue,
): Pick<EarnedFigures, 'forecast' | 'toSpend' | 'spare'> {
  if (cpi === null || cpi === 0) return { forecast: null, toSpend: null, spare: null };
  const forecast = tenth(budget / cpi);
  return { forecast, toSpend: tenth(Math.max(0, forecast - actual)), spare: tenth(budget - forecast) };
}

/** The figures of a scope on the plan's day, these projects run without end; null when nothing in it is estimated. */
export function earnedFiguresOf(plan: ValuePlan, ongoing: Ongoing): (scope: ValueScope) => EarnedFigures | null {
  const workOf = earnedWorkOf(plan, ongoing);
  const today = dayNumber(plan.today);
  return (scope) => {
    const work = workOf(scope);
    if (work === null) return null;
    const value = valueBy(work, today);
    const budget = work.pieces.reduce((sum, { estimate }) => sum + estimate, 0);
    const dated = work.pieces.filter(({ isDated }) => isDated);
    const isOngoing = dated.length === 0;
    return {
      ...value,
      isOngoing,
      budget: tenth(budget),
      ahead: isOngoing ? null : tenth(earnedBy(dated, today) - plannedBy(dated, today)),
      saved: tenth(value.earned - value.actual),
      ...forecastOf(budget, value),
      donePercent: Math.round((value.earned / budget) * 100),
      curve: curveOf(work, today),
      milestones: milestonesOf(plan, scope, today),
    };
  };
}
