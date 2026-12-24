// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Days of a year that are found, not written: the Monday of a month, the working day a holiday moves to, Easter Sunday.
 *
 * @remarks
 * Easter is the Sunday after the full moon counted by the church's tables, not by the sky: the same count for both
 * churches, the Orthodox one on the Julian calendar, 13 days behind. Both hold for the years 1900 to 2099.
 */
import { addDays } from './days.ts';

/** Days in a week. */
const WEEK = 7;

/** Sunday, as the first day of a week by its number. */
const SUNDAY = 0;

/** A day of the week by its number after Sunday. */
export const [MONDAY, THURSDAY, SATURDAY] = [1, 4, 6] as const;

/** The day of the week an ISO day is. */
export function weekdayOf(date: string): number {
  return new Date(date).getUTCDay();
}

/** The first such day of the week on or after the day. */
export function nextWeekday(date: string, weekday: number): string {
  return addDays(date, (weekday - weekdayOf(date) + WEEK) % WEEK);
}

/** The last such day of the week on or before the day. */
export function lastWeekday(date: string, weekday: number): string {
  return addDays(date, -((weekdayOf(date) - weekday + WEEK) % WEEK));
}

/** The day itself, or the Monday after it when it is on a weekend. */
export function workdayFrom(date: string): string {
  return weekdayOf(date) === SATURDAY || weekdayOf(date) === SUNDAY ? nextWeekday(date, MONDAY) : date;
}

/** The years the moon takes to come back to the same day. */
const MOON_YEARS = 19;

/** A full moon of the western Easter this many days after 21 March, or more, counts a day earlier. */
const LATE_MOON = 28;

/** Days from 21 March to the full moon of Easter, by the year and its church's shift. */
function moonAfter(year: number, shift: number): number {
  return (MOON_YEARS * (year % MOON_YEARS) + shift) % 30;
}

/** Easter Sunday of the western churches. */
export function easterOf(year: number): string {
  const moon = moonAfter(year, 24);
  return nextWeekday(addDays(`${String(year)}-03-22`, moon >= LATE_MOON ? moon - 1 : moon), SUNDAY);
}

/** Easter Sunday of the Orthodox churches. */
export function orthodoxEasterOf(year: number): string {
  return nextWeekday(addDays(`${String(year)}-04-04`, moonAfter(year, 15)), SUNDAY);
}
