// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's calendar: its months counted from January 2026, months added with a short month's last day, how
 * far ahead a day reaches, the earlier of two days, Mondays, working days and the Friday before a weekend.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  addMonths,
  ahead,
  earlier,
  isWeekend,
  lastWorkingDay,
  mondayFrom,
  monthOf,
  monthStart,
  workingDays,
} from '../../src/infrastructure/demo/calendar.ts';

test("months are counted from the studio's first, across years", () => {
  assert.deepEqual(
    [
      monthOf('2026-01-01'),
      monthOf('2026-12-31'),
      monthOf('2027-06-18'),
      monthStart(0),
      monthStart(11),
      monthStart(17),
    ],
    [0, 11, 17, '2026-01-01', '2026-12-01', '2027-06-01'],
  );
});

test("a month later is the same day, or a shorter month's last one, leap years included", () => {
  assert.deepEqual(
    [
      addMonths('2026-12-18', 6),
      addMonths('2026-08-31', 6),
      addMonths('2027-08-31', 6),
      addMonths('2026-03-31', 1),
      addMonths('2026-01-31', 11),
    ],
    ['2027-06-18', '2027-02-28', '2028-02-29', '2026-04-30', '2026-12-31'],
  );
});

test('a day reaches six months ahead', () => {
  assert.deepEqual([ahead('2026-12-18'), ahead('2026-12-31')], ['2027-06-18', '2027-06-30']);
});

test('weekends, the next Monday, and the working days between two days', () => {
  assert.deepEqual(
    [
      [isWeekend('2026-12-19'), isWeekend('2026-12-20'), isWeekend('2026-12-21')],
      [mondayFrom('2026-12-21'), mondayFrom('2026-12-22'), mondayFrom('2026-12-20')],
      workingDays('2026-12-18', '2026-12-22'),
    ],
    [
      [true, true, false],
      ['2026-12-21', '2026-12-28', '2026-12-21'],
      ['2026-12-18', '2026-12-21', '2026-12-22'],
    ],
  );
});

test('the earlier of two days, whichever is given first', () => {
  assert.deepEqual(
    [earlier('2026-01-29', '2026-02-03'), earlier('2026-02-03', '2026-01-29'), earlier('2026-02-03', '2026-02-03')],
    ['2026-01-29', '2026-01-29', '2026-02-03'],
  );
});

test('a working day is its own last working day; a Saturday and a Sunday give the Friday before', () => {
  assert.deepEqual(
    [
      lastWorkingDay('2026-12-18'),
      lastWorkingDay('2026-12-19'),
      lastWorkingDay('2026-12-20'),
      lastWorkingDay('2026-12-21'),
    ],
    ['2026-12-18', '2026-12-18', '2026-12-18', '2026-12-21'],
  );
});
