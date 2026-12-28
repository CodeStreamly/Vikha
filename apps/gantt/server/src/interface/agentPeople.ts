// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tool of a person's card: what they do, how they are reached, the weeks they work, whose public holidays
 * are theirs and their days of leave a year, kept by the use case and the rules of the page.
 *
 * @remarks
 * What was sent is laid over the card as the plan holds it then, so an agent names only what it changes. What a person
 * agreed to is no field here: a change of it waits for a person's yes, which an agent cannot ask for yet.
 *
 * @security a card's save - only by one who may edit people, and the days of leave only by one who may edit time off
 */
import type { CardContacts, GanttPerson } from '@vikha/domain';
import { z } from 'zod';
import { authorOf } from '../application/author.ts';
import { keepCard, type CardAsked } from '../application/personCards.ts';
import { RefusedError } from '../domain/recording.ts';
import { peopleReached } from '../domain/seen.ts';
import type { Caller } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { askerOf, viewerIn } from './agentReach.ts';
import { AUTHOR, byAgent } from './agentRecords.ts';
import { tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import { CARD } from './cardBodies.ts';
import { cardSources } from './cards.ts';
import type { Services } from './services.ts';

/** The fields of a card as its save takes them. */
const { role, email, chat, tz, leave, weeks, countries } = CARD.shape;

/** A card to change. */
const CHANGE = z.strictObject({
  person: z.string().min(1).max(300).describe('Whose card, by the id read_people gives'),
  role: role.exactOptional(),
  email: email.exactOptional(),
  chat: chat.exactOptional().describe('Their messenger, as they are reached there'),
  tz: tz.exactOptional().describe('The time zone by its IANA name, such as Europe/Kyiv; empty: not said'),
  leave: leave.describe('The days of leave a year; null: not counted. Only for one who may edit time off'),
  weeks: weeks.describe(
    'Every working week set, in place of those there: from which day, and the hours of its seven days from Monday',
  ),
  countries: countries.describe(
    'Whose public holidays are theirs, every one set, in place of those there: from which day, and the country; null: the workspace’s',
  ),
  ...AUTHOR,
});

/** The fields an agent may name of a card. */
type Said = Omit<z.infer<typeof CHANGE>, 'person' | 'by' | 'comment'>;

/** What the history calls each field: its name alone, since not everybody who reads the line may see what it says. */
const CALLED: Readonly<Record<keyof Said, string>> = {
  role: 'role',
  email: 'e-mail',
  chat: 'messenger',
  tz: 'time zone',
  leave: 'days of leave',
  weeks: 'working week',
  countries: 'public holidays',
};

/** The person as the one the agent acts for sees them. */
async function personOf(services: Services, id: string, caller: Caller): Promise<GanttPerson> {
  const { plan } = await services.plan.last();
  const person = peopleReached(plan, await viewerIn(services, caller)).find((one) => one.id === id);
  if (person === undefined) throw new RefusedError(`No person «${id}» among those that may be seen`);
  return person;
}

/** How the person is reached and what they do, as their card says it. */
function contactsOf({ card }: GanttPerson): CardContacts {
  if (card === undefined) return { role: '', email: '', chat: '', tz: '' };
  return { role: card.role, email: card.email, chat: card.chat, tz: card.tz };
}

/** Refuse a change that names nothing, or days of leave from one who may not set them. */
function checked(said: Said, { access }: Caller): void {
  if (Object.keys(said).length === 0) throw new RefusedError('Name at least one field to change');
  if (said.leave !== undefined && access.areas.timeOff !== 'edit') {
    throw new RefusedError('Only one who may edit time off sets the days of leave');
  }
}

/** Change the fields said of the person's card, and answer with the person. */
async function changed(
  services: Services,
  sent: z.infer<typeof CHANGE>,
  caller: Caller,
): Promise<{ readonly person: GanttPerson }> {
  const { person: id, by, comment, ...said } = sent;
  checked(said, caller);
  const person = await personOf(services, id, caller);
  const fields = Object.entries(CALLED).flatMap(([field, called]) => (field in said ? [called] : []));
  const asked: CardAsked = { person: id, seen: person.card?.log.length ?? 0, card: { ...contactsOf(person), ...said } };
  const line = {
    ...{ action: 'person.edit' as const, by: await authorOf(services.workspace, caller.person?.email ?? null, by) },
    ...{ comment, summary: `${byAgent(caller)}${person.name}: ${fields.join(', ')}` },
  };
  return { person: await keepCard(cardSources(services), asked, { asker: askerOf(caller), change: line }) };
}

/** The tools of the people. */
export const PEOPLE_CHANGED: readonly Registering[] = [
  tool({
    ...{ name: 'change_person', title: 'Change a person’s card', hints: CHANGES, input: CHANGE },
    need: { area: 'people', level: 'edit' },
    description:
      'Changes the fields named of a person’s card and leaves the others as they are: what they do, how they are ' +
      'reached, their working weeks, whose public holidays are theirs, and their days of leave a year. Only for one ' +
      'who may edit people. What a person agreed to (the contract, its days and terms) is changed on the page.',
    run: changed,
  }),
];
