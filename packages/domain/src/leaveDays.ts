// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Days of leave: how many a person has in a calendar year, how many are used, wait for a decision and are left.
 *
 * @remarks
 * The design system's `GanttLeave`. Only time off of the kind `leave` takes days, one for each day it covers that the
 * person works and that is no public holiday of theirs, from that day's own year; a part of a day takes its part.
 * Approved leave is used, leave asked for waits. Nothing of it is stored, so leave made shorter or taken back gives its
 * days back by itself.
 */
import { dayNumber, isoDay, type IsoDate } from './days.ts';
import { holidayFor, type HolidayDays } from './holidays.ts';
import type { PersonSet } from './personCard.ts';
import type { GanttPerson } from './plan.ts';
import { isTaken, type TimeOffEntry } from './timeOff.ts';
import { workdaysOf } from './workingWeek.ts';

/** A person's leave in one calendar year, in days to a hundredth; `left` is below zero when more was approved. */
export interface LeaveYear {
  year: number;
  days: number;
  used: number;
  waiting: number;
  left: number;
}

/** What of the plan days of leave read. */
interface LeavePlan {
  readonly today: IsoDate;
  readonly timeOff: readonly TimeOffEntry[];
  readonly holidays?: HolidayDays;
}

/** A person as their leave reads them. */
type LeaveTaker = Pick<GanttPerson, 'id' | 'norm'> & PersonSet;

/** How much of a day of leave a day takes from this person, for these hours away (null: the whole day). */
type DayTaken = (day: number, hours: number | null) => number;

/** A figure to a hundredth, as the chart rounds it. */
function hundredth(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The calendar year of a day by its number. */
function yearOf(day: number): number {
  return Number(isoDay(day).split('-')[0]);
}

/** What each day takes of this person's leave, with their hours a month when Settings sets them. */
function takenFrom(person: LeaveTaker, holidays: HolidayDays | undefined, hoursMonth: number | undefined): DayTaken {
  const { isOn, hoursOn } = workdaysOf(person, hoursMonth);
  const isHoliday = holidayFor(holidays, person.countries);
  return (day, hours) => {
    if (!isOn(day) || isHoliday(day)) return 0;
    return hours === null ? 1 : Math.min(1, hours / hoursOn(day));
  };
}

/** The days this time off takes from a year. */
function takenIn(year: number, { from, to, hours }: TimeOffEntry, taken: DayTaken): number {
  let days = 0;
  for (let day = dayNumber(from); day <= dayNumber(to); day++) {
    if (yearOf(day) === year) days += taken(day, hours);
  }
  return hundredth(days);
}

/**
 * The person's leave this year, and next year's once some of it is taken or asked for; none while nobody set their days
 * a year.
 */
export function leaveYearsOf(plan: LeavePlan, person: LeaveTaker, hoursMonth?: number): LeaveYear[] {
  const days = person.leave?.days;
  if (days === undefined) return [];
  const taken = takenFrom(person, plan.holidays, hoursMonth);
  const leave = plan.timeOff.filter((away) => away.person === person.id && away.kind === 'leave');
  const thisYear = yearOf(dayNumber(plan.today));
  return [thisYear, thisYear + 1]
    .map((year) => {
      const sumOf = (some: readonly TimeOffEntry[]): number =>
        hundredth(some.reduce((sum, away) => sum + takenIn(year, away, taken), 0));
      const used = sumOf(leave.filter(isTaken));
      const waiting = sumOf(leave.filter(({ state }) => state === 'asked'));
      return { year, days, used, waiting, left: hundredth(days - used) };
    })
    .filter(({ year, used, waiting }) => year === thisYear || used > 0 || waiting > 0);
}
