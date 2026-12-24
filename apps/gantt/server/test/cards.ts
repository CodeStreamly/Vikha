// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of people's cards and the notes on them: the stores in memory, Dana's card as kept and as the page sends
 * it, a change of it, and who makes one.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/cardFactories.test.ts`.
 */
import type { CardAgreement, CardChange, LeaveYear, PersonCountry, PersonWeek } from '@vikha/domain';
import type { CardsStore, NotesStore, Opened, PersonNote } from '../src/application/ports.ts';
import { unchangedSince } from '../src/domain/conflict.ts';
import type { CardChanging, CardSent, CardStep, ChangedCard, KeptCard } from '../src/domain/keepingCards.ts';
import { makeEmail } from './factories.ts';
import { MemoryKept } from './memoryKept.ts';

/** What Dana agreed to: a contractor for the year 2026. */
export function makeAgreement(over: Partial<CardAgreement> = {}): CardAgreement {
  return {
    contract: 'contractor',
    contractFrom: '2026-01-01',
    contractTo: '2026-12-31',
    terms: 'By the hour',
    ...over,
  };
}

/** Poland's public holidays from Monday 7 Dec 2026 on. */
export function makeCountry(over: Partial<PersonCountry> = {}): PersonCountry {
  return { from: '2026-12-07', country: 'PL', ...over };
}

/** A working week from Monday 7 Dec 2026 on: four long days, from Monday to Thursday. */
export function makeWeek(over: Partial<PersonWeek> = {}): PersonWeek {
  return { from: '2026-12-07', hours: [10, 10, 10, 10, 0, 0, 0], ...over };
}

/** The leave of 2026 of a person with 24 days a year, nothing of it used or waiting. */
export function makeLeaveYear(over: Partial<LeaveYear> = {}): LeaveYear {
  return { year: 2026, days: 24, used: 0, waiting: 0, left: 24, ...over };
}

/** Dana's card as one who is not sent her agreement sends it. */
export function makeCardSent(over: Partial<CardSent> = {}): CardSent {
  return { role: 'Developer', email: makeEmail(), chat: '@dana', tz: 'Europe/Kyiv', ...over };
}

/** What Dana's card says, her agreement too, no working week, country or days of leave set. */
export function makeCardFields(over: Partial<CardAgreement> = {}): ChangedCard['card'] {
  return { ...makeCardSent(), ...makeAgreement(over), weeks: [], countries: [], leave: null };
}

/** Dana's card as kept, with her agreement and no line of its history. */
export function makeKeptCard(over: Partial<KeptCard> = {}): KeptCard {
  return { person: 'dev-1', ...makeCardFields(), log: [], ...over };
}

/** A change of a card by Pat, in the words the page writes, with no comment. */
export function makeCardChange(over: Partial<CardChange> = {}): CardChange {
  return { action: 'person.edit', by: 'pm-1', comment: '', summary: 'told by the page', ...over };
}

/** A line of a card's history, by Pat at 14:05 on 3 Dec 2026, that changed the role. */
export function makeCardStep(over: Partial<CardStep> = {}): CardStep {
  return { ...makeCardChange(), at: '2026-12-03T14:05', before: { role: '' }, ...over };
}

/** Pat, who is sent the agreement and may set the leave, changing a card on a plan with Dana and Pat, at 14:05 on 3 Dec 2026. */
export function makeCardChanging(over: Partial<CardChanging> = {}): CardChanging {
  const people = new Set(['dev-1', 'pm-1']);
  const may = { isAgreementSeen: true, canSetLeave: true };
  return { change: makeCardChange(), people, ...may, at: '2026-12-03T14:05', ...over };
}

/** The cards kept in memory, by the person. */
export class MemoryCards extends MemoryKept<KeptCard> implements CardsStore {
  /** The store with these kept before. */
  constructor(...given: readonly KeptCard[]) {
    super(given, ({ person }) => person);
  }

  /** Keep the card changed, at the version it was opened on. */
  async change({ id, seen }: Opened, change: (held: KeptCard | null) => ChangedCard): Promise<KeptCard> {
    const held = await Promise.resolve(this.kept.get(id) ?? null);
    const log = held?.log ?? [];
    unchangedSince(log, seen, 'card');
    const { card, step } = change(held);
    const kept = { ...card, person: id, log: [...log, step] };
    this.kept.set(id, kept);
    return kept;
  }
}

/** The notes kept in memory, by the author and then the person. */
export class MemoryNotes implements NotesStore {
  readonly kept = new Map<string, Record<string, PersonNote>>();

  /** The notes this author keeps. */
  of(author: string): Promise<Readonly<Record<string, PersonNote>>> {
    return Promise.resolve(this.kept.get(author) ?? {});
  }

  /** Keep the note in place of the one before; null: none any more. */
  keep(author: string, person: string, note: PersonNote | null): Promise<void> {
    const others = Object.entries(this.kept.get(author) ?? {}).filter(([id]) => id !== person);
    this.kept.set(author, Object.fromEntries(note === null ? others : [...others, [person, note]]));
    return Promise.resolve();
  }
}
