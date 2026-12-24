// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Days as the chart counts them: a day number from 1970-01-01, weeks from Monday, Saturday and Sunday off.
 *
 * @remarks
 * The design system's `GanttDates` counts the same way, so a week or a span of working days is the same on the server
 * and on the page. A day is ISO text (`2026-12-01`) at the edges and a whole number inside a rule.
 */

/** An ISO day, `2026-12-01`. */
export type IsoDate = string;

/** Milliseconds in a day. */
const DAY_MS = 86_400_000;

/** «YYYY-MM-DD» at the start of an ISO timestamp. */
const ISO_DAY_LENGTH = 10;

/** Days in a week. */
const WEEK = 7;

/** The day number of an ISO day, counted from 1970-01-01. */
export function dayNumber(iso: IsoDate): number {
  return Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
}

/** The ISO day of a day number. */
export function isoDay(day: number): IsoDate {
  return new Date(day * DAY_MS).toISOString().slice(0, ISO_DAY_LENGTH);
}

/** The day of the week as JavaScript counts it: 0 Sunday … 6 Saturday. */
function weekday(day: number): number {
  return new Date(day * DAY_MS).getUTCDay();
}

/** Whether a day is a Saturday or a Sunday. */
export function isWeekend(day: number): boolean {
  const of = weekday(day);
  return of === 0 || of === WEEK - 1;
}

/** The Monday on or before a day. */
export function mondayOf(day: number): number {
  return day - ((weekday(day) + WEEK - 1) % WEEK);
}

/** How many days from one to another, both included, are as asked; none when the span ends before it starts. */
export function countDays(from: number, to: number, isAsked: (day: number) => boolean): number {
  let count = 0;
  for (let day = from; day <= to; day++) if (isAsked(day)) count++;
  return count;
}

/** Whether a day is one of Monday to Friday. */
export function isWeekday(day: number): boolean {
  return !isWeekend(day);
}

/** Working days from one day to another, both included; a weekend day does not count, nor a span that ends before it starts. */
export function workingDays(from: number, to: number): number {
  return countDays(from, to, isWeekday);
}

/** The first and last day numbers of the month a day is in. */
export function monthOf(day: number): readonly [number, number] {
  const date = new Date(day * DAY_MS);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()];
  return [Date.UTC(year, month, 1) / DAY_MS, Date.UTC(year, month + 1, 0) / DAY_MS];
}

/** The ISO day `count` days after another (before it when negative). */
export function addDays(iso: IsoDate, count: number): IsoDate {
  return isoDay(dayNumber(iso) + count);
}
