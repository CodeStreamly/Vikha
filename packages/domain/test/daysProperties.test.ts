// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The chart's days for every day, not only those of `days.test.ts`: a day's number gives it back, every week starts
 * on a Monday no more than six days before, and every seven days in a row hold five working days.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { dayNumber, isoDay, isWeekend, mondayOf, workingDays } from '../src/days.ts';

/** Any day from 1900 to 2199, as a day number. */
const days = fc.integer({ min: -25_567, max: 84_000 });

test.prop([days])('a day’s number and its ISO day give each other back', (day) => {
  assert.equal(dayNumber(isoDay(day)), day);
});

test.prop([days])('a week starts on a Monday, on the day or up to six days before it', (day) => {
  const monday = mondayOf(day);
  assert.deepEqual([new Date(isoDay(monday)).getUTCDay(), day - monday <= 6, day >= monday], [1, true, true]);
});

test.prop([days])('every seven days in a row hold five working days and two weekend days', (day) => {
  const weekend = [0, 1, 2, 3, 4, 5, 6].filter((after) => isWeekend(day + after)).length;
  assert.deepEqual([workingDays(day, day + 6), weekend], [5, 2]);
});
