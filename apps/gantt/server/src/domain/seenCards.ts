// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose card a person sees and how much of it, and whose working weeks, countries and days of leave a year.
 *
 * @remarks
 * A card goes to whoever sees people, and a person's own always to them. The agreement goes only to one who sees people
 * and money and to the person: anyone else gets no field of it, and of a line of the history that touched it only who
 * and when. The line itself stays, since a card's version is the length of its history. The weeks somebody works and the
 * countries whose public holidays are theirs go to whoever sees people, to one who sees the load or edits time off, which
 * are counted from them, and to the person. How many days of leave they have a year goes only to them and to one who
 * edits time off. That a name is the person's own choice goes to them alone: it tells their page whether to show it or
 * their account's.
 *
 * @security every plan and list of people sent - what a person agreed to leaves only to them and to those who see money,
 *   and their days of leave only to them and to those who decide on time off
 */
import { AGREEMENT_FIELDS, type CardLine, type GanttPerson, type PersonCard } from '@vikha/domain';
import type { Looking } from './looking.ts';
import { isTimeOffWhole } from './seenTimeOff.ts';

/** Whether the one who looks is sent what this person agreed to. */
export function isAgreementSeen({ access, person }: Looking, whose: string): boolean {
  const { people, money } = access.areas;
  return person === whose || (people !== 'none' && money !== 'none');
}

/** Whether the one who looks is sent this person's card. */
function isCardSeen({ access, person }: Looking, whose: string): boolean {
  return person === whose || access.areas.people !== 'none';
}

/** Whether the one who looks is sent the weeks this person works and the countries set for them. */
function areDaysSeen(looking: Looking, whose: string): boolean {
  const { people, load } = looking.access.areas;
  return people !== 'none' || load !== 'none' || isTimeOffWhole(looking, whose);
}

/** The line for one not sent the agreement: one that touched it says who and when alone. */
function openLine(line: CardLine): CardLine {
  const { at, by, action } = line;
  return line.money === false ? line : { at, by, action, summary: 'Card changed', comment: '', money: false };
}

/** The card with nothing of the agreement. */
function openCard(card: PersonCard): PersonCard {
  const open = { ...card, log: card.log.map(openLine) };
  for (const field of AGREEMENT_FIELDS) Reflect.deleteProperty(open, field);
  return open;
}

/** The person with nothing of the days they work. */
function withoutDays(person: GanttPerson): GanttPerson {
  const known = { ...person };
  delete known.weeks;
  delete known.countries;
  return known;
}

/** The person with nothing of their days of leave a year. */
function withoutLeave(person: GanttPerson): GanttPerson {
  const known = { ...person };
  delete known.leave;
  return known;
}

/** The person without whether they chose their name. */
function withoutNamer(person: GanttPerson): GanttPerson {
  const known = { ...person };
  delete known.named;
  return known;
}

/** The person with their card, their weeks, countries and days of leave as far as the one who looks may see them. */
export function withCardSeen({ card, ...rest }: GanttPerson, looking: Looking): GanttPerson {
  const told = looking.person === rest.id ? rest : withoutNamer(rest);
  const known = isTimeOffWhole(looking, told.id) ? told : withoutLeave(told);
  const person = areDaysSeen(looking, known.id) ? known : withoutDays(known);
  if (card === undefined || !isCardSeen(looking, person.id)) return person;
  return { ...person, card: isAgreementSeen(looking, person.id) ? card : openCard(card) };
}
