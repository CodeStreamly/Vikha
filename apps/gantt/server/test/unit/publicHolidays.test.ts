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

/** A country's holidays of one year, each as its month, day and name, by day. */
function namedIn(code: string, year: number): string[] {
  const listed = holidayLists(`${String(year)}-06-01`)[code] ?? [];
  return listed.filter(({ date }) => date.startsWith(String(year))).map(({ date, name }) => `${date.slice(5)} ${name}`);
}

test.each(['UA', 'PL', 'DE', 'GB', 'US'])('the days counted for %s are the official ones', (code) => {
  assert.deepEqual(countedDays(code), officialDays(code));
});

test.each([
  [
    'UA',
    2023,
    ["01-01 New Year's Day", '01-07 Christmas Day (Julian calendar)', "03-08 International Women's Day"],
    ['04-16 Easter Sunday', '05-01 Labour Day', '05-09 Victory day over Nazism in World War II'],
    ['06-04 Trinity Sunday', '06-28 Constitution Day', '07-28 Statehood Day', '08-24 Independence Day'],
    ['10-01 Defenders of Ukraine Day', '12-25 Christmas Day'],
  ],
  [
    'PL',
    2025,
    ["01-01 New Year's Day", '01-06 Epiphany', '04-20 Easter Sunday', '04-21 Easter Monday', '05-01 Labour Day'],
    ['05-03 Constitution Day', '06-08 Pentecost', '06-19 Corpus Christi', '08-15 Assumption Day'],
    ["11-01 All Saints' Day", '11-11 Independence Day', '12-24 Christmas Eve', '12-25 Christmas Day'],
    ['12-26 Second Day of Christmas'],
  ],
  [
    'DE',
    2023,
    ["01-01 New Year's Day", '04-07 Good Friday', '04-10 Easter Monday', '05-01 Labour Day', '05-18 Ascension Day'],
    ['05-29 Whit Monday', '10-03 German Unity Day', '12-25 Christmas Day', '12-26 Second Day of Christmas'],
  ],
  [
    'GB',
    2023,
    ["01-02 New Year's Day", '04-07 Good Friday', '04-10 Easter Monday', '05-01 Early May bank holiday'],
    ['05-08 Bank holiday for the coronation', '05-29 Spring bank holiday', '08-28 Summer bank holiday'],
    ['12-25 Christmas Day', '12-26 Boxing Day'],
  ],
  [
    'US',
    2023,
    ["01-02 New Year's Day", '01-16 Birthday of Martin Luther King, Jr.', "02-20 Washington's Birthday"],
    ['05-29 Memorial Day', '06-19 Juneteenth National Independence Day', '07-04 Independence Day'],
    ['09-04 Labor Day', '10-09 Columbus Day', '11-10 Veterans Day', '11-23 Thanksgiving Day', '12-25 Christmas Day'],
  ],
] as const)('every holiday of %s in %s carries the name its calendar gives it', (code, year, ...rows) => {
  assert.deepEqual(namedIn(code, year), rows.flat());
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
