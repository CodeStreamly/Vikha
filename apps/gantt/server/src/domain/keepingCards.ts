// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's card kept in Vikha: how they are reached, what they do, the agreement they work under and the weeks they
 * work (`keepingWeeks.ts`), each change one more line of its history.
 *
 * @remarks
 * What a change touched is told here from the card as kept, never taken from the page: a line that touched the agreement
 * is read only by those the agreement is sent to (`seenCards.ts`).
 *
 * @security the agreement - it changes only by one it is sent to; whatever anyone else sends of it, it stays as it was
 */
import {
  AGREEMENT_FIELDS,
  type CardAgreement,
  type CardChange,
  type CardContacts,
  type GanttPerson,
  type LogEntry,
  type PersonCard,
  type PersonWeek,
} from '@vikha/domain';
import { weeksOf } from './keepingWeeks.ts';
import { changeProblem, FieldRefusedError, logged, RefusedError } from './recording.ts';

/** The working weeks set for a person, the earliest first. */
interface CardWeeks {
  readonly weeks: readonly PersonWeek[];
}

/** What a card says of a person. */
type CardFields = CardContacts & CardAgreement & CardWeeks;

/** A card as the page sends it: the agreement only by one it was sent to, the weeks only by one who holds some. */
export type CardSent = CardContacts & Partial<CardAgreement> & Partial<CardWeeks>;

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

/** Who changes a card and why: the plan's people, whether they are sent the agreement, and now to the minute. */
export interface CardChanging {
  readonly change: CardChange;
  readonly people: ReadonlySet<string>;
  readonly isAgreementSeen: boolean;
  readonly at: string;
}

/** The card of a person nobody said anything of. */
const EMPTY: CardFields = {
  ...{ role: '', email: '', chat: '', tz: '' },
  ...{ contract: 'none', contractFrom: null, contractTo: null, terms: '' },
  weeks: [],
};

/** The fields of a card, in the order they are compared. */
const FIELDS = ['role', 'email', 'chat', 'tz', 'weeks', ...AGREEMENT_FIELDS] as const;

/** An address as it is written: something before and after its at sign, with a dot after. */
const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/u;

/** The agreement as kept: with no agreement there are no days of it. */
function agreementOf({ contract, contractFrom, contractTo, terms }: CardAgreement): CardAgreement {
  const isNone = contract === 'none';
  const days = { contractFrom: isNone ? null : contractFrom, contractTo: isNone ? null : contractTo };
  return { contract, ...days, terms: terms.trim() };
}

/** What a card says, without whose it is and its history. */
function fieldsOf({ role, email, chat, tz, contract, contractFrom, contractTo, terms, weeks }: KeptCard): CardFields {
  return { role, email, chat, tz, contract, contractFrom, contractTo, terms, weeks };
}

/** What the card says once this is sent: the agreement as it was, unless the one who sends it is sent it. */
function said(held: CardFields, sent: CardSent, { isAgreementSeen }: CardChanging): CardFields {
  const { role, email, chat, tz, weeks = held.weeks, ...agreement } = sent;
  const contacts = { role: role.trim(), email: email.trim(), chat: chat.trim(), tz };
  return {
    ...held,
    ...contacts,
    weeks: weeksOf(weeks),
    ...(isAgreementSeen ? agreementOf({ ...held, ...agreement }) : {}),
  };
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
 * @throws RefusedError when nothing changed, or when the address, the days, the weeks, who changes it, why or the summary is wrong.
 */
export function changedCard(held: KeptCard | null, sent: CardSent, changing: CardChanging): ChangedCard {
  const { change, people, at } = changing;
  const problem = changeProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  const was = held === null ? EMPTY : fieldsOf(held);
  const card = said(was, sent, changing);
  checked(card);
  const before = changedOf(was, card);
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
    const { at, by, action, summary, comment } = step;
    return { at, by, action, summary, comment, ...(isOfAgreement(step) ? {} : { money: false as const }) };
  });
  return { role, email, chat, tz, contract, contractFrom, contractTo, terms, log: lines };
}

/** The person of the plan with what is kept of them: their card, and the weeks set for them. */
export function withCard(person: GanttPerson, kept: KeptCard): GanttPerson {
  return { ...person, card: cardShown(kept), weeks: [...kept.weeks] };
}
