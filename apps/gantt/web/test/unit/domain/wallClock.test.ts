// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A moment on the clock of a time zone, to the minute: across a day, a year, and at midnight. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minuteIn, wallTimeOf } from '../../../src/domain/wallClock.ts';

void test('a moment is told by the zone asked for, the day too, midnight as 00', () => {
  const moment = new Date('2026-12-31T22:05:59Z');
  assert.deepEqual(
    ['UTC', 'Europe/Kyiv', 'Asia/Tbilisi', 'America/New_York'].map((zone) => minuteIn(moment, zone)),
    ['2026-12-31T22:05', '2027-01-01T00:05', '2027-01-01T02:05', '2026-12-31T17:05'],
  );
});

void test('a moment written in UTC or another zone keeps its seconds, and what is no moment is left as it is', () => {
  const moments = ['2026-12-25T23:40:09Z', '2026-12-26T01:40:09+02:00', ''];
  assert.deepEqual(
    moments.map((moment) => wallTimeOf(moment, 'Europe/Kyiv')),
    ['2026-12-26T01:40:09', '2026-12-26T01:40:09', ''],
  );
});
