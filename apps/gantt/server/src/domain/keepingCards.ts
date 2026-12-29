// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's card kept in Vikha: how they are reached, what they do, the agreement they work under, the weeks they work
 * (`keepingWeeks.ts`), whose public holidays are theirs (`keepingCountries.ts`) and their days of leave a year, each
 * change one more line of its history.
 *
 * @remarks
 * What a change touched is told here from the card as kept, never taken from the page: a line that touched the agreement
 * is read only by those the agreement is sent to (`seenCards.ts`).
 *
 * @security a card - the agreement changes only by one who may change the person's contract, the rest only by one who
 *   may change their card, and of it the days of leave only by one who also decides on their time off; a part closed to
 *   whoever sends it stays as it was, whatever they send, so an answer never tells them of it
 */
import {
  AGREEMENT_FIELDS,
  type CardAgreement,
  type CardChange,
  type CardContacts,
  type GanttPerson,
  type LogEntry,
  type PersonCard,
  type PersonCountry,
  type PersonLeave,
  type PersonWeek,
} from '@vikha/domain';
import { countriesOf } from './keepingCountries.ts';
import { LackingRightError, OF_PEOPLE } from './needs.ts';
import { weeksOf } from './keepingWeeks.ts';
import { changeProblem, FieldRefusedError, logged, RefusedError, without } from './recording.ts';

/** The most days of leave a year. */
const MOST_LEAVE = 366;

/** The working weeks and the countries set for a person, each the earliest first, and their days of leave a year (null: not counted). */
interface CardDays {
  readonly weeks: readonly PersonWeek[];
  readonly countries: readonly PersonCountry[];
  readonly leave: PersonLeave | null;
}

/** What a card says of a person. */
type CardFields = CardContacts & CardAgreement & CardDays;

/** A card as the page sends it: the agreement and the leave only by one they were sent to, the weeks and countries only by one who holds some. */
export type CardSent = CardContacts & Partial<CardAgreement> & Partial<CardDays>;

/** A line of a card's history, with each field it gave a new value as it was before. */
export interface CardStep extends LogEntry<'person.edit'> {
  readonly before: Partial<CardFields>;
}

/** A card as kept, with whose it is and its history. */
export interface KeptCard extends CardFields {
  readonly person: string;
  readonly log: readonly CardStep[];
}

/** A card as a change leaves it, and the line of its history. */
export interface ChangedCard {
  readonly card: CardFields;
  readonly step: CardStep;
}

/** What a part of a card is to one who sends it: theirs to change, only told, or closed to them. */
export type PartOpen = 'change' | 'see' | 'closed';

/**
 * Who changes a card and why: the plan's people, what the agreement and the rest of the card are to them, whether they
 * may set the leave, and now to the minute.
 */
export interface CardChanging {
  readonly change: CardChange;
  readonly people: ReadonlySet<string>;
  readonly contacts: PartOpen;
  readonly agreement: PartOpen;
  readonly canSetLeave: boolean;
  readonly at: string;
}

/** The card of a person nobody said anything of. */
const EMPTY: CardFields = {
  ...{ role: '', email: '', chat: '', tz: '' },
  ...{ contract: 'none', contractFrom: null, contractTo: null, terms: '' },
  ...{ weeks: [], countries: [], leave: null },
};

/** The fields of a card, in the order they are compared. */
const FIELDS = ['role', 'email', 'chat', 'tz', 'weeks', 'countries', 'leave', ...AGREEMENT_FIELDS] as const;

/** An address as it is written: something before and after its at sign, with a dot after. */
const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/u;

/** The agreement as kept: with no agreement there are no days of it. */
function agreementOf({ contract, contractFrom, contractTo, terms }: CardAgreement): CardAgreement {
  const isNone = contract === 'none';
  const days = { contractFrom: isNone ? null : contractFrom, contractTo: isNone ? null : contractTo };
  return { contract, ...days, terms: terms.trim() };
}

/** The weeks, the countries and the leave of a card. */
function daysOf({ weeks, countries, leave }: CardFields): CardDays {
  return { weeks, countries, leave };
}

/** The days of leave a year as they are kept: to a tenth, as the window takes them. */
function leaveOf(leave: PersonLeave | null): PersonLeave | null {
  if (leave === null) return null;
  if (leave.days < 0 || leave.days > MOST_LEAVE) {
    throw new FieldRefusedError('leave', `the days of leave a year are from 0 to ${String(MOST_LEAVE)}`);
  }
  return { days: Math.round(leave.days * 10) / 10 };
}

/** What the card says once this is sent: a part closed to the one who sends it as it was, and the leave unless they may change it. */
function said(
  held: CardFields,
  sent: CardSent,
  { contacts: rest, agreement: agreed, canSetLeave }: CardChanging,
): CardFields {
  const { role, email, chat, tz, weeks, countries, leave, ...agreement } = { ...daysOf(held), ...sent };
  const contacts = { role: role.trim(), email: email.trim(), chat: chat.trim(), tz };
  const days = {
    weeks: weeksOf(weeks),
    countries: countriesOf(countries),
    leave: canSetLeave ? leaveOf(leave) : held.leave,
  };
  return {
    ...held,
    ...(rest === 'closed' ? {} : { ...contacts, ...days }),
    ...(agreed === 'closed' ? {} : agreementOf({ ...held, ...agreement })),
  };
}

/**
 * Refuse a change of a part of the card that the one who sends it is told and may not change.
 *
 * @throws LackingRightError naming what they may not change.
 */
function refuseBeyond(before: Partial<CardFields>, { contacts, agreement }: CardChanging): void {
  const isAgreed = AGREEMENT_FIELDS.some((key) => key in before);
  const isRest = Object.keys(before).some((key) => !AGREEMENT_FIELDS.some((one) => one === key));
  if (isRest && contacts !== 'change') throw new LackingRightError(OF_PEOPLE.changed);
  if (isAgreed && agreement !== 'change') throw new LackingRightError(OF_PEOPLE.agreed);
}

/** Refuse a card whose address or days are wrong, naming the field. */
function checked({ email, contractFrom, contractTo }: CardFields): void {
  if (email !== '' && !ADDRESS.test(email)) throw new FieldRefusedError('email', 'this is no e-mail address');
  if (contractFrom !== null && contractTo !== null && contractTo < contractFrom) {
    throw new FieldRefusedError('contractTo', 'the last day cannot be before the first');
  }
}

/** Whether a field has the value it had. */
function isSame(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** Each field that has a new value, as it was. */
function changedOf(held: CardFields, card: CardFields): Partial<CardFields> {
  return Object.fromEntries(FIELDS.filter((key) => !isSame(held[key], card[key])).map((key) => [key, held[key]]));
}

/**
 * The card as this change leaves it, with the line of its history; `held` is null for a person who has none yet.
 *
 * @throws LackingRightError when a part they may not change did; RefusedError when nothing changed, or when the address, the days, the weeks, the countries, the leave, who changes it, why or the summary is wrong.
 */
export function changedCard(held: KeptCard | null, sent: CardSent, changing: CardChanging): ChangedCard {
  const { change, people, at } = changing;
  const problem = changeProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  const was: CardFields = held === null ? EMPTY : without(held, ['person', 'log']);
  const card = said(was, sent, changing);
  const before = changedOf(was, card);
  refuseBeyond(before, changing);
  checked(card);
  if (Object.keys(before).length === 0) throw new RefusedError('nothing of the card changed');
  return { card, step: { ...logged(change, at), before } };
}

/** Whether a change touched the agreement. */
function isOfAgreement({ before }: CardStep): boolean {
  return AGREEMENT_FIELDS.some((key) => key in before);
}

/** The card as the plan holds it, each line that tells nothing of the agreement marked so. */
function cardShown({ log, role, email, chat, tz, contract, contractFrom, contractTo, terms }: KeptCard): PersonCard {
  const lines = log.map((step) => {
    const line = without(step, ['before']);
    return isOfAgreement(step) ? line : { ...line, money: false as const };
  });
  return { role, email, chat, tz, contract, contractFrom, contractTo, terms, log: lines };
}

/** The person of the plan with what is kept of them: their card, and the weeks, countries and days of leave set for them. */
export function withCard(person: GanttPerson, kept: KeptCard): GanttPerson {
  const { weeks, countries, leave } = kept;
  return { ...person, card: cardShown(kept), weeks: [...weeks], countries: [...countries], leave };
}
