// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The public holidays of the countries Vikha knows, counted by their laws for any year: no service is asked, so a copy
 * with no internet has them too.
 *
 * @remarks
 * Each country's list is the days nobody works by law all over it, as its government lists them: the German ones of
 * every state, the British ones of England and Wales, the American federal ones on the day they are observed. A holiday
 * that moves off a weekend is listed only on the day it moves to. A country's law of today is taken to hold in the years
 * ahead; a day given for one year alone is written by its year. The lists start in {@link FIRST_YEAR}.
 *
 * In Ukraine public holidays are working days by law while martial law lasts: a team that works on them says so in its
 * settings, day by day.
 */
import { HOLIDAY_COUNTRIES, type PublicHoliday } from '@vikha/domain';
import { addDays, byKeys } from './days.ts';
import {
  easterOf,
  lastWeekday,
  MONDAY,
  nextWeekday,
  orthodoxEasterOf,
  SATURDAY,
  THURSDAY,
  weekdayOf,
  workdayFrom,
} from './yearDays.ts';

/** The first year the lists hold. */
const FIRST_YEAR = 2023;

/** How many years after this one the lists hold. */
const YEARS_AHEAD = 2;

/** A holiday's day and its name. */
type Listed = readonly [date: string, name: string];

/** A country's holidays in a year, given how a day of that year is written from its month and day. */
type Listing = (year: number, on: (monthDay: string) => string) => readonly Listed[];

/** The holiday only in the years this holds for. */
function when(isKept: boolean, ...listed: Listed): readonly Listed[] {
  return isKept ? [listed] : [];
}

/** The holidays on the same day every year, by its month and day: `12-25 Christmas Day`. */
function yearly(year: number, ...said: readonly string[]): readonly Listed[] {
  return said.map((day) => [`${String(year)}-${day.slice(0, 5)}`, day.slice(6)]);
}

/** The holidays that move with Easter Sunday, by how many days after it they are. */
function afterEaster(easter: string, named: Readonly<Record<number, string>>): readonly Listed[] {
  return Object.entries(named).map(([days, name]) => [addDays(easter, Number(days)), name]);
}

/** Ukraine: since 2023-09 Christmas is on 25 December alone, Statehood Day on 15 July and Victory day on 8 May. */
const ukrainian: Listing = (year, on) => {
  const isOld = year < 2024;
  return [
    ...yearly(year, "01-01 New Year's Day", "03-08 International Women's Day", '05-01 Labour Day'),
    ...yearly(year, '06-28 Constitution Day', '08-24 Independence Day', '10-01 Defenders of Ukraine Day'),
    ...yearly(year, '12-25 Christmas Day'),
    ...afterEaster(orthodoxEasterOf(year), { 0: 'Easter Sunday', 49: 'Trinity Sunday' }),
    ...when(isOld, on('01-07'), 'Christmas Day (Julian calendar)'),
    [on(isOld ? '05-09' : '05-08'), 'Victory day over Nazism in World War II'],
    [on(isOld ? '07-28' : '07-15'), 'Statehood Day'],
  ];
};

/** Poland: Christmas Eve is a holiday since 2025. */
const polish: Listing = (year, on) => [
  ...yearly(year, "01-01 New Year's Day", '01-06 Epiphany', '05-01 Labour Day', '05-03 Constitution Day'),
  ...yearly(year, '08-15 Assumption Day', "11-01 All Saints' Day", '11-11 Independence Day'),
  ...when(year >= 2025, on('12-24'), 'Christmas Eve'),
  ...yearly(year, '12-25 Christmas Day', '12-26 Second Day of Christmas'),
  ...afterEaster(easterOf(year), { 0: 'Easter Sunday', 1: 'Easter Monday', 49: 'Pentecost', 60: 'Corpus Christi' }),
];

/** Germany: the holidays of every state. */
const german: Listing = (year) => [
  ...yearly(year, "01-01 New Year's Day", '05-01 Labour Day', '10-03 German Unity Day'),
  ...yearly(year, '12-25 Christmas Day', '12-26 Second Day of Christmas'),
  ...afterEaster(easterOf(year), {
    ...{ [-2]: 'Good Friday', 1: 'Easter Monday' },
    ...{ 39: 'Ascension Day', 50: 'Whit Monday' },
  }),
];

/** The United Kingdom: the bank holidays of England and Wales, one on a weekend on the next working day. */
const british: Listing = (year, on) => {
  const christmas = workdayFrom(on('12-25'));
  return [
    ...afterEaster(easterOf(year), { [-2]: 'Good Friday', 1: 'Easter Monday' }),
    [workdayFrom(on('01-01')), "New Year's Day"],
    [nextWeekday(on('05-01'), MONDAY), 'Early May bank holiday'],
    ...when(year === 2023, on('05-08'), 'Bank holiday for the coronation'),
    [lastWeekday(on('05-31'), MONDAY), 'Spring bank holiday'],
    [lastWeekday(on('08-31'), MONDAY), 'Summer bank holiday'],
    [christmas, 'Christmas Day'],
    [workdayFrom(addDays(christmas, 1)), 'Boxing Day'],
  ];
};

/** The day an American holiday is observed: the Friday before a Saturday, the Monday after a Sunday. */
function observed(date: string): string {
  return weekdayOf(date) === SATURDAY ? addDays(date, -1) : workdayFrom(date);
}

/** The United States: the federal holidays. */
const american: Listing = (_year, on) => [
  [observed(on('01-01')), "New Year's Day"],
  [nextWeekday(on('01-15'), MONDAY), 'Birthday of Martin Luther King, Jr.'],
  [nextWeekday(on('02-15'), MONDAY), "Washington's Birthday"],
  [lastWeekday(on('05-31'), MONDAY), 'Memorial Day'],
  [observed(on('06-19')), 'Juneteenth National Independence Day'],
  [observed(on('07-04')), 'Independence Day'],
  [nextWeekday(on('09-01'), MONDAY), 'Labor Day'],
  [nextWeekday(on('10-08'), MONDAY), 'Columbus Day'],
  [observed(on('11-11')), 'Veterans Day'],
  [nextWeekday(on('11-22'), THURSDAY), 'Thanksgiving Day'],
  [observed(on('12-25')), 'Christmas Day'],
];

/** Each country's list. */
const LISTINGS: Readonly<Record<(typeof HOLIDAY_COUNTRIES)[number], Listing>> = {
  ...{ UA: ukrainian, PL: polish, DE: german },
  ...{ GB: british, US: american },
};

/** A country's holidays that a year's law gives, by day. */
function holidaysOf(listing: Listing, year: number): PublicHoliday[] {
  return listing(year, (monthDay) => `${String(year)}-${monthDay}`)
    .map(([date, name]) => ({ date, name }))
    .sort(byKeys(({ date }) => [date]));
}

/** Every country's public holidays by its code, from the first year kept to two years after the one of this day. */
export function holidayLists(today: string): Record<string, PublicHoliday[]> {
  const count = new Date(today).getUTCFullYear() + YEARS_AHEAD - FIRST_YEAR + 1;
  const years = Array.from({ length: count }, (_, place) => FIRST_YEAR + place);
  return Object.fromEntries(
    HOLIDAY_COUNTRIES.map((code) => [code, years.flatMap((year) => holidaysOf(LISTINGS[code], year))]),
  );
}
