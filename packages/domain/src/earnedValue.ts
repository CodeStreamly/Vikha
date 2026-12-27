// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Earned value in hours on the plan's day: what was planned by it, what is earned, what it took, and the two indexes.
 *
 * @remarks
 * The design system's `GanttRules.evm`; what each hour counts as is `earnedWork.ts`. An index is null until its base is
 * half an hour. The work of a project without end, and work nobody gave a day, has no schedule to judge, so earned per
 * planned is counted without it.
 */
import { dayNumber } from './days.ts';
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

/** The hours planned, earned and spent by a day, and what they make: earned per planned, earned per spent. */
export interface EarnedValue {
  readonly planned: number;
  readonly earned: number;
  readonly actual: number;
  readonly spi: number | null;
  readonly cpi: number | null;
}

/** The fewest hours an index is counted from. */
const LEAST_BASE = 0.5;

/** Earned hours per hour of the base, to a hundredth; null for a base too small to tell. */
function indexFrom(earned: number, base: number): number | null {
  return base >= LEAST_BASE ? Math.round((earned / base) * 100) / 100 : null;
}

/** The value of this work by the end of a day. */
export function valueBy({ pieces, logs }: EarnedWork, day: number): EarnedValue {
  const dated = pieces.filter(({ isDated }) => isDated);
  const [planned, earned, actual] = [plannedBy(pieces, day), earnedBy(pieces, day), spentBy(logs, day)];
  const spi = indexFrom(earnedBy(dated, day), plannedBy(dated, day));
  return { planned, earned, actual, spi, cpi: indexFrom(earned, actual) };
}

/** The earned value of a scope on the plan's day, these projects run without end; null when nothing in it is estimated. */
export function earnedValueOf(plan: ValuePlan, ongoing: Ongoing): (scope: ValueScope) => EarnedValue | null {
  const workOf = earnedWorkOf(plan, ongoing);
  return (scope) => {
    const work = workOf(scope);
    return work === null ? null : valueBy(work, dayNumber(plan.today));
  };
}
