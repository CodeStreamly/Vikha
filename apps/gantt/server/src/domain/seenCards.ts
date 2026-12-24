// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose card a person sees and how much of it, and whose working weeks and countries.
 *
 * @remarks
 * A card goes to whoever sees people, and a person's own always to them. The agreement goes only to one who sees people
 * and money and to the person: anyone else gets no field of it, and of a line of the history that touched it only who
 * and when. The line itself stays, since a card's version is the length of its history. The weeks somebody works and the
 * countries whose public holidays are theirs go to whoever sees people, to one who sees the load, which is counted from
 * them, and to the person.
 *
 * @security every plan and list of people sent - what a person agreed to leaves only to them and to those who see money
 */
import { AGREEMENT_FIELDS, type Access, type CardLine, type GanttPerson, type PersonCard } from '@vikha/domain';

/** Who looks: their access, and who they are on the plan (null: nobody). */
export interface Looking {
  readonly access: Access;
  readonly person: string | null;
}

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
function areDaysSeen({ access, person }: Looking, whose: string): boolean {
  const { people, load } = access.areas;
  return person === whose || people !== 'none' || load !== 'none';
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

/** The person with their card, their weeks and their countries as far as the one who looks may see them. */
export function withCardSeen({ card, ...known }: GanttPerson, looking: Looking): GanttPerson {
  const person = areDaysSeen(looking, known.id) ? known : withoutDays(known);
  if (card === undefined || !isCardSeen(looking, person.id)) return person;
  return { ...person, card: isAgreementSeen(looking, person.id) ? card : openCard(card) };
}

/** Who changed the cards the one who looks is sent, of these people. */
export function cardAuthorsOf(people: readonly GanttPerson[], looking: Looking): string[] {
  return people.flatMap(({ id, card }) => (isCardSeen(looking, id) ? (card?.log ?? []).map(({ by }) => by) : []));
}
