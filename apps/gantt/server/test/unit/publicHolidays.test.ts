// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The public holidays counted for a country are the ones its official calendar gives, for every year it could be read. */
import assert from 'node:assert/strict';
import { expect, test } from 'vitest';
import { holidayLists } from '../../src/domain/publicHolidays.ts';
import { easterOf, orthodoxEasterOf } from '../../src/domain/yearDays.ts';
import { OFFICIAL_DAYS } from '../holidays.ts';

/** The official days of a country, whole, by day. */
function officialDays(code: string): string[] {
  const years = OFFICIAL_DAYS[code] ?? [];
  return years
    .flatMap((days, place) => days.split(' ').map((day) => (day.length > 5 ? day : `${String(2023 + place)}-${day}`)))
    .sort();
}

/** The counted days of a country up to the last year its official calendar gives. */
function countedDays(code: string): string[] {
  const last = `${String(2022 + (OFFICIAL_DAYS[code] ?? []).length)}-12-32`;
  const listed = holidayLists('2028-06-01')[code] ?? [];
  return listed.map(({ date }) => date).filter((date) => date < last);
}

/** The holiday a country has on this day; undefined when it has none. */
function nameOn(code: string, date: string): string | undefined {
  return holidayLists('2026-12-23')[code]?.find((holiday) => holiday.date === date)?.name;
}

test.each(['UA', 'PL', 'DE', 'GB', 'US'])('the days counted for %s are the official ones', (code) => {
  assert.deepEqual(countedDays(code), officialDays(code));
});

test('the lists run from 2023 to two years after today’s', () => {
  const days = (holidayLists('2026-12-23')['PL'] ?? []).map(({ date }) => date);
  assert.deepEqual([days.at(0), days.at(-1)], ['2023-01-01', '2028-12-26']);
});

test.each([
  ['UA', '2023-01-07', 'Christmas Day (Julian calendar)'],
  ['UA', '2026-05-31', 'Trinity Sunday'],
  ['PL', '2024-12-24', undefined],
  ['PL', '2025-12-24', 'Christmas Eve'],
  ['DE', '2026-05-14', 'Ascension Day'],
  ['GB', '2027-12-28', 'Boxing Day'],
  ['US', '2027-12-31', "New Year's Day"],
])('in %s the day %s is %s', (code, date, name) => {
  expect(nameOn(code, date)).toBe(name);
});

test.each([
  [1954, '1954-04-18', '1954-04-25'],
  [1981, '1981-04-19', '1981-04-26'],
  [2038, '2038-04-25', '2038-04-25'],
  [2049, '2049-04-18', '2049-04-25'],
  [2076, '2076-04-19', '2076-04-26'],
])('Easter of %s is on %s in the west, on %s for the Orthodox', (year, western, orthodox) => {
  assert.deepEqual([easterOf(year), orthodoxEasterOf(year)], [western, orthodox]);
});
