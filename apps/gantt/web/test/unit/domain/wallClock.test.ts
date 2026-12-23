// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A moment on the clock of a time zone, to the minute: across a day, a year, and at midnight. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minuteIn } from '../../../src/domain/wallClock.ts';

void test('a moment is told by the zone asked for, the day too, midnight as 00', () => {
  const moment = new Date('2026-12-31T22:05:59Z');
  assert.deepEqual(
    ['UTC', 'Europe/Kyiv', 'Asia/Tbilisi', 'America/New_York'].map((zone) => minuteIn(moment, zone)),
    ['2026-12-31T22:05', '2027-01-01T00:05', '2027-01-01T02:05', '2026-12-31T17:05'],
  );
});
