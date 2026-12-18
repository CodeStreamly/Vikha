// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's time off: each person away every four months, their turns a month apart in the team's order, a
 * week or two from a Monday to a Friday, shown from its first day, and on the team under its own person only.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { studioTeam, timeOffUntil } from '../../src/infrastructure/demo/people.ts';

test("each person is away every four months, their turns a month apart in the team's order", () => {
  const months = new Map<string, string[]>();
  for (const away of timeOffUntil('2026-11-30')) {
    months.set(away.person, [...(months.get(away.person) ?? []), away.from.slice(0, 7)]);
  }
  assert.deepEqual(Object.fromEntries(months), {
    'acct-pm': ['2026-04', '2026-08'],
    'acct-nadia': ['2026-03', '2026-07', '2026-11'],
    'acct-omar': ['2026-02', '2026-06', '2026-10'],
    'acct-lee': ['2026-01', '2026-05', '2026-09'],
    'acct-sofia': ['2026-04', '2026-08'],
    'acct-theo': ['2026-03', '2026-07', '2026-11'],
  });
});

test('a time off runs from a Monday to a Friday, one week or two', () => {
  const shapes = timeOffUntil('2027-12-17').map(({ from, to }) =>
    [new Date(from).getUTCDay(), new Date(to).getUTCDay(), (Date.parse(to) - Date.parse(from)) / 86_400_000].join(),
  );
  assert.deepEqual([...new Set(shapes)].toSorted(), ['1,5,11', '1,5,4']);
});

test('a time off is shown from its first day on, not the day before', () => {
  const nadia = (day: string): string[] =>
    timeOffUntil(day)
      .filter((away) => away.person === 'acct-nadia')
      .map((away) => away.from);
  assert.deepEqual(
    [nadia('2026-11-08'), nadia('2026-11-09')],
    [
      ['2026-03-09', '2026-07-20'],
      ['2026-03-09', '2026-07-20', '2026-11-09'],
    ],
  );
});

test("the team holds each person's own time off and nobody else's", () => {
  const counts = (studioTeam('2026-11-30').person ?? []).map((person) => [person.account, person.away?.length]);
  assert.deepEqual(counts, [
    ['acct-pm', 2],
    ['acct-nadia', 3],
    ['acct-omar', 3],
    ['acct-lee', 3],
    ['acct-sofia', 2],
    ['acct-theo', 3],
  ]);
});
