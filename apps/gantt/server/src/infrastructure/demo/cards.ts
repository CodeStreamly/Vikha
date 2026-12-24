// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cards of the studio's people but the PM, whose seat its newcomer takes: how each is reached, what they do and, of
 * two, the agreement they work under.
 */
import type { CardAgreement } from '@vikha/domain';
import type { DemoCard } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import { studioFile } from './sources.ts';

/** A year in days. */
const YEAR = 365;

/** Half a year in days. */
const HALF_YEAR = 182;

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

/** The cards of the studio's people on this day. */
export function studioCards(day: string): readonly DemoCard[] {
  const { people, seat, timezone } = studioFile();
  const agreements = agreementsOn(day);
  return people
    .filter(([person]) => person !== seat)
    .map(([person, name, email, , role]) => {
      const chat = `@${(name.split(' ')[0] ?? name).toLowerCase()}`;
      const contacts = { role: role.charAt(0).toUpperCase() + role.slice(1), email, chat, tz: timezone };
      return { person, card: { ...contacts, ...agreements.get(person) } };
    });
}
