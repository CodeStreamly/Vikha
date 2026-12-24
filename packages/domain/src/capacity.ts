// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's capacity in a week: the hours of the days they work, less their days off and the hours of part-day
 * absences and their public holidays.
 *
 * @remarks
 * Only approved time off counts (`timeOff.ts`).
 * The design system's `GanttRules.offDays`, `partOff` and the norm of `weeklyLoad`. The days and their hours are the
 * person's own (`workingWeek.ts`); time off on a day they do not work takes nothing. A part-day absence takes its hours
 * from the day it starts (none when they are none or below), two on one day summed, at most that working day. A public
 * holiday inside time off is one day off (`holidays.ts`).
 */
import { dayNumber } from './days.ts';
import { isTaken, type TimeOffEntry } from './timeOff.ts';
import type { Workdays } from './workingWeek.ts';

/** What of the plan's time off a capacity reads; no `hours` is whole days off, as null is, and no `state` is approved. */
export type Absence = Pick<TimeOffEntry, 'person' | 'from' | 'to'> & Partial<Pick<TimeOffEntry, 'hours' | 'state'>>;

/** A person's week as the time they have for work, and what time off took from it. */
export interface Capacity {
  /** The week's norm in hours, to a tenth and never below zero. */
  readonly norm: number;
  /** Working days off as a whole, public holidays among them. */
  readonly offDays: number;
  /** Hours away on part of a day, to a tenth. */
  readonly offHours: number;
}

/** A person's time away: whole days off, and the hours away of each day with a part-day absence. */
interface Away {
  readonly days: ReadonlySet<number>;
  readonly hours: ReadonlyMap<number, number>;
}

/** What takes a person's working days from them: the plan's time off, and which days are holidays for them. */
interface DaysOff {
  readonly timeOff: readonly Absence[];
  readonly isHoliday: (day: number) => boolean;
}

/** Days in a week. */
const WEEK = 7;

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

/** The person's time away, from the plan's time off. */
function awayOf(timeOff: readonly Absence[], person: string, workdays: Workdays): Away {
  const hours = new Map<number, number>();
  for (const { from, hours: away } of takenBy(timeOff, person)) {
    if (away === undefined || away === null) continue;
    const day = dayNumber(from);
    hours.set(day, Math.min(workdays.longestOn(day), (hours.get(day) ?? 0) + Math.max(0, away)));
  }
  return { days: wholeDaysOff(timeOff, person), hours };
}

/** A person's capacity in each week by its Monday's day number, on their working days. */
export function capacityOf(
  { timeOff, isHoliday }: DaysOff,
  person: string,
  workdays: Workdays,
): (monday: number) => Capacity {
  const away = awayOf(timeOff, person, workdays);
  return (monday) => {
    const week = Array.from({ length: WEEK }, (_, place) => monday + place).filter(workdays.isOn);
    const worked = week.filter((day) => !away.days.has(day) && !isHoliday(day));
    const partHours = worked.reduce((sum, day) => sum + (away.hours.get(day) ?? 0), 0);
    const hours = worked.reduce((sum, day) => sum + workdays.hoursOn(day), 0);
    const offDays = week.length - worked.length;
    return { norm: Math.max(0, tenth(hours - partHours)), offDays, offHours: tenth(partHours) };
  };
}
