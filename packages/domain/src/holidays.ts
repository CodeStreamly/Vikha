// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Public holidays: which day is a holiday for whom.
 *
 * @remarks
 * The design system's `GanttHolidays`. A day the workspace adds is off for everyone; a listed day it works on is off
 * for nobody; any other listed day is off for those whose country lists it. A person's country counts from its day until
 * the next one's, the workspace's before the first and where theirs is null, so the past stays as it was when it
 * changes.
 */
import { dayNumber, isoDay } from './days.ts';
import type { PersonCountry } from './personCard.ts';

/** The countries whose public holidays Vikha knows, by their ISO codes. */
export const HOLIDAY_COUNTRIES = ['UA', 'PL', 'DE', 'GB', 'US'] as const;

/** A country's code where one is chosen, or `none`: no public holidays. */
export const NO_HOLIDAYS = 'none';

/** One public holiday: its day (`YYYY-MM-DD`) and its name. */
export interface PublicHoliday {
  date: string;
  name: string;
}

/** What a workspace says of public holidays: its country, the listed days it works on, the days it adds. */
export interface WorkspaceHolidays {
  country: string;
  off: string[];
  own: PublicHoliday[];
}

/** The public holidays of a plan: what its workspace says of them, and each country's list by its code. */
export interface PublicHolidays extends WorkspaceHolidays {
  lists: Record<string, PublicHoliday[]>;
}

/** A holiday as this rule reads it, whatever its name is written as. */
type Dated = Pick<PublicHoliday, 'date'>;

/** What of the public holidays this rule reads. */
export interface HolidayDays {
  readonly country: string;
  readonly lists: Readonly<Record<string, readonly Dated[]>>;
  readonly off: readonly string[];
  readonly own: readonly Dated[];
}

/** The person's own country on each day by its number; null: the workspace's. */
function ownCountryOf(countries: readonly PersonCountry[]): (day: number) => string | null {
  const latestFirst = countries
    .map(({ from, country }) => ({ from: dayNumber(from), country }))
    .sort((one, other) => other.from - one.from);
  return (day) => latestFirst.find(({ from }) => from <= day)?.country ?? null;
}

/** Whether each day, by its number, is a public holiday for a person with these countries; never without holidays. */
export function holidayFor(
  holidays: HolidayDays | undefined,
  countries: readonly PersonCountry[] = [],
): (day: number) => boolean {
  if (holidays === undefined) return () => false;
  const countryOn = ownCountryOf(countries);
  const [own, worked] = [new Set(holidays.own.map(({ date }) => date)), new Set(holidays.off)];
  const listed = new Map(
    Object.entries(holidays.lists).map(([code, days]) => [code, new Set(days.map(({ date }) => date))]),
  );
  return (day) => {
    const date = isoDay(day);
    if (own.has(date) || worked.has(date)) return own.has(date);
    return listed.get(countryOn(day) ?? holidays.country)?.has(date) === true;
  };
}
