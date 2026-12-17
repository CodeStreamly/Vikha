// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Moments read in the team's time zone: the day and the minute there, across midnight and summer time, and a wall
 * time there as a moment.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dayIn, minuteIn, wallTime } from '../../src/infrastructure/zone.ts';

test('a moment late in the UTC evening is already the next day in Kyiv, written at midnight as 00', () => {
  const moment = new Date('2026-12-03T22:30:00Z');
  assert.deepEqual([dayIn(moment, 'Europe/Kyiv'), minuteIn(moment, 'Europe/Kyiv')], ['2026-12-04', '2026-12-04T00:30']);
});

test('the minute in New York in summer is four hours behind UTC', () => {
  assert.equal(minuteIn(new Date('2026-07-01T09:05:00Z'), 'America/New_York'), '2026-07-01T05:05');
});

test('a wall time in Kyiv is two hours ahead of UTC in winter and three in summer', () => {
  assert.deepEqual(
    [wallTime('2026-12-03T14:05:00', 'Europe/Kyiv'), wallTime('2026-07-01T14:05:00', 'Europe/Kyiv')].map((moment) =>
      moment.toISOString(),
    ),
    ['2026-12-03T12:05:00.000Z', '2026-07-01T11:05:00.000Z'],
  );
});
