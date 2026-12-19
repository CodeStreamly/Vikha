// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's capacity in a week: their norm in hours, less their days off and the hours of part-day absences.
 *
 * @remarks
 * The design system's `GanttRules.offDays`, `partOff` and the norm of `weeklyLoad`. The norm is the person's hours a
 * month from Settings, spread over each month's working days (a week across two months takes its share of each), else
 * their weekly norm. A part-day absence takes its hours from the day it starts (none when they are none or below),
 * two on one day summed, at most a working day (the weekly norm over five, eight hours when the person has none).
 */
import { dayNumber, monthOf, workingDays } from './days.ts';
import type { GanttPerson, TimeOffEntry } from './plan.ts';

/** A person's time away: whole days off, and the hours away of each day with a part-day absence. */
interface Away {
  readonly days: ReadonlySet<number>;
  readonly hours: ReadonlyMap<number, number>;
}

/** Working days in a week: Monday to Friday. */
const WORKDAYS = 5;

/** Hours of a working day when a person has no weekly norm. */
const DAY_HOURS_WITHOUT_NORM = 8;

/** A figure to a tenth, as the chart rounds it. */
export function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The person's time away, from the plan's time off. */
function awayOf(timeOff: readonly TimeOffEntry[], person: GanttPerson): Away {
  const days = new Set<number>();
  const hours = new Map<number, number>();
  const dayHours = person.norm ? person.norm / WORKDAYS : DAY_HOURS_WITHOUT_NORM;
  for (const entry of timeOff.filter((away) => away.person === person.id)) {
    if (entry.hours === null) {
      for (let day = dayNumber(entry.from); day <= dayNumber(entry.to); day++) days.add(day);
    } else {
      const day = dayNumber(entry.from);
      hours.set(day, Math.min(dayHours, (hours.get(day) ?? 0) + Math.max(0, entry.hours)));
    }
  }
  return { days, hours };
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
 * A person's norm for each week by its Monday's day number, to a tenth and never below zero: their hours a month when
 * set (`hoursMonth`), else their weekly norm.
 */
export function normOf(
  timeOff: readonly TimeOffEntry[],
  person: GanttPerson,
  hoursMonth: number | undefined,
): (monday: number) => number {
  const away = awayOf(timeOff, person);
  return (monday) => {
    const [daysOff, partHours] = awayInWeek(away, monday);
    const hours =
      hoursMonth === undefined
        ? (person.norm * (WORKDAYS - daysOff)) / WORKDAYS
        : monthHoursIn(away, monday, hoursMonth);
    return Math.max(0, tenth(hours - partHours));
  };
}
