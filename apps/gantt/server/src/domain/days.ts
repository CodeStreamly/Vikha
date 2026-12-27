// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Days as the chart writes them, `2026-12-01`: checked, compared as text and counted in whole days.
 *
 * @remarks
 * A day is ISO text everywhere in the domain; two days compare as strings. Nothing here reads the clock.
 */

/** «YYYY-MM-DD» at the start of a date or an ISO-8601 timestamp. */
const DAY_LENGTH = 10;

/** The shape of an ISO day. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** «YYYY-MM-DD» of a date or an ISO-8601 timestamp; null when there is none. */
export function day(stamp: string | null | undefined): string | null {
  return stamp !== null && stamp !== undefined && stamp.length >= DAY_LENGTH ? stamp.slice(0, DAY_LENGTH) : null;
}

/** The day of a moment, `2026-12-03` of `2026-12-03T14:05`. */
export function dayOf(at: string): string {
  return at.slice(0, DAY_LENGTH);
}

/** Whether the text is a real day of the calendar, `2026-02-30` not being one. */
export function isDay(text: string): boolean {
  const moment = new Date(`${text}T00:00:00Z`);
  return ISO_DAY.test(text) && !Number.isNaN(moment.getTime()) && moment.toISOString().startsWith(text);
}

/** The day `count` days after `iso` (before it when negative): the shared domain's count, the page's too. */
export { addDays } from '@vikha/domain';

/** The smaller of two strings as Python's `sorted` orders them: by code point. */
export function byText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Orders by several keys in turn, each compared as text or as a number. */
export function byKeys<T>(keys: (row: T) => readonly (string | number)[]): (a: T, b: T) => number {
  return (a, b) => {
    const left = keys(a);
    const right = keys(b);
    for (const [index, value] of left.entries()) {
      const other = right[index] ?? '';
      if (value !== other) return value < other ? -1 : 1;
    }
    return 0;
  };
}
