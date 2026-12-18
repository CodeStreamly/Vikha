// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's calendar: the day it started, its months counted from then, working days, and how far ahead of
 * a day the demo is laid out.
 *
 * @remarks
 * The studio's life is one fixed timeline from its first day; a day only says how much of it is shown. Days are ISO
 * text and compare as strings (`domain/days.ts`).
 */
import { addDays } from '../../domain/days.ts';

/** The studio's first day. */
export const STUDIO_START = '2026-01-01';

/** How many months past today the demo holds: work planned, payments expected, procurements booked. */
const AHEAD_MONTHS = 6;

/** The days of a week. */
const WEEK = 7;

/** The number of the month a day falls in, counted from the studio's first month (January 2026 is 0). */
export function monthOf(day: string): number {
  const [year = 0, month = 0] = day.split('-').map(Number);
  return (year - 2026) * 12 + month - 1;
}

/** The first day of the month with this number. */
export function monthStart(month: number): string {
  const year = 2026 + Math.floor(month / 12);
  return `${String(year)}-${String((month % 12) + 1).padStart(2, '0')}-01`;
}

/** The earlier of two days. */
export function earlier(one: string, other: string): string {
  return [one, other].toSorted()[0] ?? one;
}

/** The same day `count` months later, or the month's last day when that month is shorter. */
export function addMonths(day: string, count: number): string {
  const target = monthOf(day) + count;
  const last = addDays(monthStart(target + 1), -1);
  return earlier(`${monthStart(target).slice(0, 8)}${day.slice(8)}`, last);
}

/** The last day the demo holds when today is this day: six months on. */
export function ahead(today: string): string {
  return addMonths(today, AHEAD_MONTHS);
}

/** Whether the day is a Saturday or a Sunday. */
export function isWeekend(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** The day itself on a working day, else the Friday before it. */
export function lastWorkingDay(day: string): string {
  if (!isWeekend(day)) return day;
  return isWeekend(addDays(day, -1)) ? addDays(day, -2) : addDays(day, -1);
}

/** The first Monday on or after the day. */
export function mondayFrom(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, (WEEK + 1 - weekday) % WEEK);
}

/** The working days from `from` to `to`, both included. */
export function workingDays(from: string, to: string): string[] {
  const days: string[] = [];
  for (let at = from; at <= to; at = addDays(at, 1)) if (!isWeekend(at)) days.push(at);
  return days;
}
