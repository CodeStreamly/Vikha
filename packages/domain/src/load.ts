// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's load: the hours of a week against its norm, and the weeks a person is over capacity.
 *
 * @remarks
 * The design system's rule (`GanttRules.weeklyLoad` and its `overNorm` problem), so the server tells an agent what the
 * page shows. What a week holds is `workload.ts`, its norm `capacity.ts`, the days they work `workingWeek.ts`, their
 * public holidays `holidays.ts`. A week that has ended reads by the hours logged, this week by the larger of logged and
 * planned, a later week by the plan. Those hours as a whole per cent of
 * the norm are under below `loadUnder`, over above `loadOver`, else within it; a week with no norm is over when it
 * holds hours. A person is over capacity in each week from this one, for `horizonWeeks`, whose load is over.
 */
import { capacityOf, tenth, type Absence, type Capacity } from './capacity.ts';
import { dayNumber, isoDay, mondayOf } from './days.ts';
import { holidayFor, type HolidayDays } from './holidays.ts';
import type { GanttPerson, GanttPlan, IsoDate, Worklog } from './plan.ts';
import { workdaysOf, type Worker } from './workingWeek.ts';
import { assignedPeople, plannedIn, workOf, type WorkItem } from './workload.ts';

/**
 * What of a plan the load reads.
 *
 * @remarks
 * Only those fields, so the page passes the design system's wider plan as it is.
 */
interface LoadPlan extends Pick<GanttPlan, 'today'> {
  readonly items: readonly WorkItem[];
  readonly timeOff: readonly Absence[];
  readonly holidays?: HolidayDays;
  readonly worklogs?: readonly Worklog[];
}

/** What of a person their load reads: the days they work, and whose public holidays are theirs. */
type Loaded = Worker & Pick<GanttPerson, 'countries'>;

/** What of a plan the weeks over capacity read: its load and its people, in the plan's order. */
interface StaffedPlan extends LoadPlan {
  readonly people: readonly (Loaded & Pick<GanttPerson, 'name'>)[];
}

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

/** Where a week stands against the plan's day: ended, the one it is in, or ahead. */
type WeekTime = 'past' | 'current' | 'ahead';

/** The hours logged on one task in a week. */
interface LoggedOn {
  readonly key: string;
  readonly hours: number;
}

/** One week of a person's load, with their capacity in it. */
export interface WeekLoad extends Capacity {
  readonly monday: IsoDate;
  readonly time: WeekTime;
  /** The hours the plan puts in the week, to a tenth. */
  readonly planned: number;
  /** The hours logged in the week, to a tenth. */
  readonly logged: number;
  /** The tasks the logged hours went to, most hours first. */
  readonly loggedOn: readonly LoggedOn[];
  /** The hours the week reads by. */
  readonly hours: number;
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

/** A person's worklogs of the week from each Monday's day number. */
function logsOf(worklogs: readonly Worklog[], person: string): (monday: number) => Worklog[] {
  const theirs = worklogs.filter((log) => log.person === person);
  return (monday) => theirs.filter(({ date }) => mondayOf(dayNumber(date)) === monday);
}

/** The hours of these worklogs task by task, most first; tasks with as many in the order they were first logged on. */
function loggedOnOf(logs: readonly Worklog[]): LoggedOn[] {
  const byKey = new Map<string, number>();
  for (const { key, hours } of logs) byKey.set(key, (byKey.get(key) ?? 0) + hours);
  return [...byKey].map(([key, hours]) => ({ key, hours })).sort((one, other) => other.hours - one.hours);
}

/** Where the week from a Monday stands against this week's Monday. */
function timeOf(monday: number, thisMonday: number): WeekTime {
  if (monday < thisMonday) return 'past';
  return monday === thisMonday ? 'current' : 'ahead';
}

/** The hours a week reads by: logged once it has ended, the larger of both this week, planned after it. */
function hoursOf(time: WeekTime, planned: number, logged: number): number {
  if (time === 'past') return logged;
  return time === 'current' ? Math.max(logged, planned) : planned;
}

/** A person's load in the week from a Monday, under these rules: read once per plan and person, then week by week. */
export function loadOf(plan: LoadPlan, rules: LoadRules): (person: Loaded) => (monday: IsoDate) => WeekLoad {
  const work = workOf(plan.items);
  const thisMonday = mondayOf(dayNumber(plan.today));
  return (person) => {
    const workdays = workdaysOf(person, rules.hoursMonth.get(person.id));
    const spreads = work(person.id, workdays.isOn);
    const logsIn = logsOf(plan.worklogs ?? [], person.id);
    const isHoliday = holidayFor(plan.holidays, person.countries);
    const capacityIn = capacityOf({ timeOff: plan.timeOff, isHoliday }, person.id, workdays);
    return (monday) => {
      const day = dayNumber(monday);
      const time = timeOf(day, thisMonday);
      const logs = logsIn(day);
      const planned = tenth(plannedIn(spreads, day));
      const logged = tenth(logs.reduce((sum, log) => sum + log.hours, 0));
      const hours = hoursOf(time, planned, logged);
      const capacity = capacityIn(day);
      const share = shareOf(hours, capacity.norm);
      const tone = toneOf(share, hours, rules);
      return { monday, time, planned, logged, loggedOn: loggedOnOf(logs), hours, ...capacity, share, tone };
    };
  };
}

/** The Mondays the load is checked on: this week's and the next ones, `horizonWeeks` in all. */
function horizonOf(plan: LoadPlan, weeks: number): IsoDate[] {
  const first = mondayOf(dayNumber(plan.today));
  return Array.from({ length: weeks }, (_, week) => isoDay(first + week * WEEK));
}

/** Every week a person with open work, not switched off, is over capacity, person by person in the plan's order. */
export function overCapacity(plan: StaffedPlan, rules: LoadRules): OverCapacity[] {
  const load = loadOf(plan, rules);
  const assigned = assignedPeople(plan.items);
  const people = plan.people.filter(({ id }) => assigned.has(id) && !rules.hiddenPeople.includes(id));
  const mondays = horizonOf(plan, rules.horizonWeeks);
  return people.flatMap((person) =>
    mondays
      .map(load(person))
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
