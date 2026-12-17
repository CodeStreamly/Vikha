// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Calendar days for every day and shift, not only the table's: a shift is undone by the opposite one across month
 * ends, leap days and years, lands on a real day, and moves forward exactly when it is positive.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { addDays, byText, isDay } from '../../src/domain/days.ts';

/** Any day from 1970 to 2199 as `YYYY-MM-DD`. */
const days = fc
  .date({ min: new Date('1970-01-01T00:00:00Z'), max: new Date('2199-12-31T00:00:00Z'), noInvalidDate: true })
  .map((moment) => moment.toISOString().slice(0, 10));

/** A shift of up to about eleven years either way. */
const shifts = fc.integer({ min: -4000, max: 4000 });

test.prop([days, shifts])('a shift and the opposite shift come back to the same day', (day, count) => {
  assert.equal(addDays(addDays(day, count), -count), day);
});

test.prop([days, shifts])('a shifted day is a real day of the calendar', (day, count) => {
  assert.equal(isDay(addDays(day, count)), true);
});

test.prop([days, shifts])('a shift moves the day forward exactly when it is positive', (day, count) => {
  assert.equal(Math.sign(byText(addDays(day, count), day)), Math.sign(count));
});

test.prop([fc.integer({ min: 1970, max: 2199 })])('the day after the end of February is the first of March', (year) => {
  const end = isDay(`${String(year)}-02-29`) ? '29' : '28';
  assert.equal(addDays(`${String(year)}-02-${end}`, 1), `${String(year)}-03-01`);
});

test.prop([fc.integer({ min: 1970, max: 2199 })])('a leap day exists exactly in the Gregorian leap years', (year) => {
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  assert.equal(isDay(`${String(year)}-02-29`), isLeap);
});
