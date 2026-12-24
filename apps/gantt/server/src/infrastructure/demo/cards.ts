// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cards of the studio's people but the PM, whose seat its newcomer takes: how each is reached, what they do, the
 * agreement two of them work under, the week one of them works, the country another one works from and the leave each has
 * a year.
 */
import type { CardAgreement, PersonCountry, PersonWeek } from '@vikha/domain';
import type { DemoCard } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import { mondayFrom } from './calendar.ts';
import { studioFile } from './sources.ts';

/** A year in days. */
const YEAR = 365;

/** Half a year in days. */
const HALF_YEAR = 182;

/** The days of leave each of them has a year. */
const LEAVE = 24;

/** The agreements known on this day, by the person: one that goes on, and one that ends in half a year. */
function agreementsOn(day: string): ReadonlyMap<string, CardAgreement> {
  const started = addDays(day, -YEAR);
  return new Map<string, CardAgreement>([
    [
      'acct-nadia',
      { contract: 'employee', contractFrom: started, contractTo: null, terms: 'Two weeks’ notice on either side' },
    ],
    [
      'acct-omar',
      {
        contract: 'contractor',
        contractFrom: started,
        contractTo: addDays(day, HALF_YEAR),
        terms: 'Paid by the month',
      },
    ],
  ]);
}

/** The working weeks known on this day, by the person: one works four long days from the next Monday on. */
function weeksOn(day: string): ReadonlyMap<string, PersonWeek[]> {
  return new Map([['acct-omar', [{ from: mondayFrom(addDays(day, 1)), hours: [8, 8, 8, 8, 0, 0, 0] }]]]);
}

/** The countries known on this day, by the person: one has worked from Poland for a year. */
function countriesOn(day: string): ReadonlyMap<string, PersonCountry[]> {
  return new Map([['acct-lee', [{ from: addDays(day, -YEAR), country: 'PL' }]]]);
}

/** The cards of the studio's people on this day. */
export function studioCards(day: string): readonly DemoCard[] {
  const { people, seat, timezone } = studioFile();
  const [agreements, weeks, countries] = [agreementsOn(day), weeksOn(day), countriesOn(day)];
  return people
    .filter(([person]) => person !== seat)
    .map(([person, name, email, , role]) => {
      const chat = `@${(name.split(' ')[0] ?? name).toLowerCase()}`;
      const contacts = { role: role.charAt(0).toUpperCase() + role.slice(1), email, chat, tz: timezone };
      const days = { weeks: weeks.get(person) ?? [], countries: countries.get(person) ?? [], leave: { days: LEAVE } };
      return { person, card: { ...contacts, ...agreements.get(person), ...days } };
    });
}
