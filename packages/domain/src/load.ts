// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's load: the hours of a week against its norm, and the weeks a person is over capacity.
 *
 * @remarks
 * The design system's rule (`GanttRules.weeklyLoad` and its `overNorm` problem), so the server tells an agent what the
 * page shows. What a week holds is `workload.ts`, its norm `capacity.ts`. A week that has ended reads by the hours
 * logged, this week by the larger of logged and planned, a later week by the plan. Those hours as a whole per cent of
 * the norm are under below `loadUnder`, over above `loadOver`, else within it; a week with no norm is over when it
 * holds hours. A person is over capacity in each week from this one, for `horizonWeeks`, whose load is over.
 */
import { normOf, tenth } from './capacity.ts';
import { dayNumber, isoDay, mondayOf } from './days.ts';
import type { GanttPerson, GanttPlan, IsoDate } from './plan.ts';
import { assignedPeople, plannedIn, workOf } from './workload.ts';

/** The load's rules from Settings (`loadRulesOf`): the shares of the norm, how far ahead, the hours a month, who is off. */
export interface LoadRules {
  /** Below this per cent of the norm a week is underload. */
  readonly loadUnder: number;
  /** Above this per cent of the norm a week is overload. */
  readonly loadOver: number;
  /** How many weeks, from this one, are checked against the norm. */
  readonly horizonWeeks: number;
  /** A person's working hours a month, by their id: their norm when set. */
  readonly hoursMonth: ReadonlyMap<string, number>;
  /** The people Settings switches off: never over capacity. */
  readonly hiddenPeople: readonly string[];
}

/** Where a week's load stands against its norm. */
export type LoadTone = 'under' | 'ok' | 'over';

/** One week of a person's load. */
export interface WeekLoad {
  readonly monday: IsoDate;
  /** The hours the plan puts in the week, to a tenth. */
  readonly planned: number;
  /** The hours logged in the week, to a tenth. */
  readonly logged: number;
  /** The hours the week reads by. */
  readonly hours: number;
  /** The week's norm in hours, to a tenth. */
  readonly norm: number;
  /** The hours as a whole per cent of the norm; null when the norm is none. */
  readonly share: number | null;
  /** Null for a week with no norm and no hours. */
  readonly tone: LoadTone | null;
}

/** A week a person is over capacity, as the problem says it: whole hours against the whole norm. */
export interface OverCapacity {
  readonly person: string;
  readonly name: string;
  readonly week: IsoDate;
  readonly hours: number;
  readonly norm: number;
}

/** Days in a week. */
const WEEK = 7;

/** The per cent of a norm the hours make; null when the norm is none. */
function shareOf(hours: number, norm: number): number | null {
  return norm > 0 ? Math.round((hours / norm) * 100) : null;
}

/** Where a week's per cent of its norm stands under these rules; with no norm, over when it holds hours. */
function toneOf(share: number | null, hours: number, rules: LoadRules): LoadTone | null {
  if (share === null) return hours > 0 ? 'over' : null;
  if (share > rules.loadOver) return 'over';
  return share < rules.loadUnder ? 'under' : 'ok';
}

/** The hours logged by a person in the week from this Monday's day number, to a tenth. */
function loggedIn(plan: GanttPlan, person: string, monday: number): number {
  const logs = plan.worklogs.filter(({ person: by, date }) => by === person && mondayOf(dayNumber(date)) === monday);
  return tenth(logs.reduce((sum, log) => sum + log.hours, 0));
}

/** The hours a week reads by: logged once it has ended, the larger of both this week, planned after it. */
function hoursOf(plan: GanttPlan, monday: number, both: readonly [number, number]): number {
  const [planned, logged] = both;
  const thisMonday = mondayOf(dayNumber(plan.today));
  if (monday < thisMonday) return logged;
  return monday === thisMonday ? Math.max(logged, planned) : planned;
}

/** A person's load in the week from a Monday, under these rules: read once per plan, then week by week. */
export function loadOf(plan: GanttPlan, rules: LoadRules): (person: GanttPerson, monday: IsoDate) => WeekLoad {
  const work = workOf(plan);
  return (person, monday) => {
    const day = dayNumber(monday);
    const planned = tenth(plannedIn(work(person.id), day));
    const logged = loggedIn(plan, person.id, day);
    const hours = hoursOf(plan, day, [planned, logged]);
    const norm = normOf(plan.timeOff, person, rules.hoursMonth.get(person.id))(day);
    const share = shareOf(hours, norm);
    return { monday, planned, logged, hours, norm, share, tone: toneOf(share, hours, rules) };
  };
}

/** The Mondays the load is checked on: this week's and the next ones, `horizonWeeks` in all. */
function horizonOf(plan: GanttPlan, weeks: number): IsoDate[] {
  const first = mondayOf(dayNumber(plan.today));
  return Array.from({ length: weeks }, (_, week) => isoDay(first + week * WEEK));
}

/** Every week a person with open work, not switched off, is over capacity, person by person in the plan's order. */
export function overCapacity(plan: GanttPlan, rules: LoadRules): OverCapacity[] {
  const load = loadOf(plan, rules);
  const assigned = assignedPeople(plan);
  const people = plan.people.filter(({ id }) => assigned.has(id) && !rules.hiddenPeople.includes(id));
  const mondays = horizonOf(plan, rules.horizonWeeks);
  return people.flatMap((person) =>
    mondays
      .map((monday) => load(person, monday))
      .filter((week) => week.tone === 'over')
      .map(({ monday, hours, norm }) => ({
        person: person.id,
        name: person.name,
        week: monday,
        hours: Math.round(hours),
        norm: Math.round(norm),
      })),
  );
}
