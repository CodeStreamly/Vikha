// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's capacity in a week: their norm in hours, less their days off and the hours of part-day absences.
 *
 * @remarks
 * Only approved time off counts (`timeOff.ts`).
 * The design system's `GanttRules.offDays`, `partOff` and the norm of `weeklyLoad`. The norm is the person's hours a
 * month from Settings, spread over each month's working days (a week across two months takes its share of each), else
 * their weekly norm, forty hours for a person with none. A part-day absence takes its hours from the day it starts (none
 * when they are none or below), two on one day summed, at most a working day (the weekly norm over five).
 */
import { dayNumber, monthOf, workingDays } from './days.ts';
import type { GanttPerson } from './plan.ts';
import { isTaken, type TimeOffEntry } from './timeOff.ts';

/** What of a person their capacity reads. */
export type Worker = Pick<GanttPerson, 'id' | 'norm'>;

/** What of the plan's time off a capacity reads; no `hours` is whole days off, as null is, and no `state` is approved. */
export type Absence = Pick<TimeOffEntry, 'person' | 'from' | 'to'> & Partial<Pick<TimeOffEntry, 'hours' | 'state'>>;

/** A person's week as the time they have for work, and what time off took from it. */
export interface Capacity {
  /** The week's norm in hours, to a tenth and never below zero. */
  readonly norm: number;
  /** Working days off as a whole. */
  readonly offDays: number;
  /** Hours away on part of a day, to a tenth. */
  readonly offHours: number;
}

/** A person's time away: whole days off, and the hours away of each day with a part-day absence. */
interface Away {
  readonly days: ReadonlySet<number>;
  readonly hours: ReadonlyMap<number, number>;
}

/** Working days in a week: Monday to Friday. */
const WORKDAYS = 5;

/** The weekly norm of a person who has none of their own. */
const USUAL_NORM = 40;

/** A figure to a tenth, as the chart rounds it. */
export function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Whether an entry is whole days off, not hours of one day. */
function isWhole({ hours }: Absence): boolean {
  return hours === undefined || hours === null;
}

/** The person's time off that takes their hours: what waits for a decision, was declined or withdrawn does not. */
function takenBy(timeOff: readonly Absence[], person: string): Absence[] {
  return timeOff.filter((away) => away.person === person && isTaken(away));
}

/** The day numbers of a person's whole days off. */
export function wholeDaysOff(timeOff: readonly Absence[], person: string): ReadonlySet<number> {
  const days = new Set<number>();
  for (const { from, to } of takenBy(timeOff, person).filter(isWhole)) {
    for (let day = dayNumber(from); day <= dayNumber(to); day++) days.add(day);
  }
  return days;
}

/** The person's weekly norm in hours: their own, else the usual one. */
function normOf({ norm }: Worker): number {
  return norm > 0 ? norm : USUAL_NORM;
}

/** The person's time away, from the plan's time off. */
function awayOf(timeOff: readonly Absence[], person: Worker): Away {
  const hours = new Map<number, number>();
  const dayHours = normOf(person) / WORKDAYS;
  for (const { from, hours: away } of takenBy(timeOff, person.id)) {
    if (away === undefined || away === null) continue;
    const day = dayNumber(from);
    hours.set(day, Math.min(dayHours, (hours.get(day) ?? 0) + Math.max(0, away)));
  }
  return { days: wholeDaysOff(timeOff, person.id), hours };
}

/** The working days of a week off, and the hours of its part-day absences. */
function awayInWeek(away: Away, monday: number): readonly [number, number] {
  let [daysOff, partHours] = [0, 0];
  for (let day = monday; day < monday + WORKDAYS; day++) {
    if (away.days.has(day)) daysOff++;
    else partHours += away.hours.get(day) ?? 0;
  }
  return [daysOff, partHours];
}

/** The hours a month spread over the working days of the week not off, each day by its own month. */
function monthHoursIn(away: Away, monday: number, hoursMonth: number): number {
  let hours = 0;
  for (let day = monday; day < monday + WORKDAYS; day++) {
    if (!away.days.has(day)) hours += hoursMonth / workingDays(...monthOf(day));
  }
  return hours;
}

/**
 * A person's capacity in each week by its Monday's day number, by their hours a month when set (`hoursMonth`), else by
 * their weekly norm.
 */
export function capacityOf(
  timeOff: readonly Absence[],
  person: Worker,
  hoursMonth: number | undefined,
): (monday: number) => Capacity {
  const away = awayOf(timeOff, person);
  return (monday) => {
    const [offDays, partHours] = awayInWeek(away, monday);
    const hours =
      hoursMonth === undefined
        ? (normOf(person) * (WORKDAYS - offDays)) / WORKDAYS
        : monthHoursIn(away, monday, hoursMonth);
    return { norm: Math.max(0, tenth(hours - partHours)), offDays, offHours: tenth(partHours) };
  };
}
