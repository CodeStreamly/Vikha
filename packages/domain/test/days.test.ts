// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Days as the chart counts them: day numbers from 1970-01-01, weeks from Monday, Saturday and Sunday off, months by
 * their first and last day.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { addDays, dayNumber, isoDay, isWeekend, mondayOf, monthOf, workingDays } from '../src/days.ts';

test('a day is numbered from 1970-01-01 and its number gives the day back', () => {
  assert.equal(dayNumber('1970-01-01'), 0);
  assert.equal(dayNumber('2026-12-07'), 20_794);
  assert.equal(isoDay(20_794), '2026-12-07');
  assert.equal(isoDay(-1), '1969-12-31');
});

test('Saturday and Sunday are the weekend, Friday and Monday are not', () => {
  const days = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map((day) => isWeekend(dayNumber(day)));
  assert.deepEqual(days, [false, true, true, false]);
});

test('a week starts on the Monday on or before a day', () => {
  const mondays = ['2026-12-06', '2026-12-07', '2026-12-09', '2026-12-13'].map((day) =>
    isoDay(mondayOf(dayNumber(day))),
  );
  assert.deepEqual(mondays, ['2026-11-30', '2026-12-07', '2026-12-07', '2026-12-07']);
});

test('working days count both ends and skip the weekend; a span that ends before it starts has none', () => {
  const span = (from: string, to: string): number => workingDays(dayNumber(from), dayNumber(to));
  assert.equal(span('2026-12-07', '2026-12-13'), 5);
  assert.equal(span('2026-12-07', '2026-12-07'), 1);
  assert.equal(span('2026-12-04', '2026-12-08'), 3);
  assert.equal(span('2026-12-12', '2026-12-13'), 0);
  assert.equal(span('2026-12-08', '2026-12-07'), 0);
});

test('a month runs from its first day to its last, a leap February to the 29th', () => {
  assert.deepEqual(monthOf(dayNumber('2026-12-17')).map(isoDay), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(monthOf(dayNumber('2028-02-01')).map(isoDay), ['2028-02-01', '2028-02-29']);
});

test('days are added across a month end and taken back across a year end', () => {
  assert.equal(addDays('2026-11-28', 10), '2026-12-08');
  assert.equal(addDays('2027-01-03', -5), '2026-12-29');
});
