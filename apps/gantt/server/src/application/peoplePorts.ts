// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a workspace keeps about its people: their time off, their cards and the notes on them. */
import type { ChangedCard, KeptCard } from '../domain/keepingCards.ts';
import type { Opened } from './paymentPorts.ts';
import type { TimeOffStore } from './timeOffPorts.ts';

/** The cards of a workspace, each with its history. */
export interface CardsStore {
  /** Every one. */
  all(): Promise<readonly KeptCard[]>;
  /**
   * Keep the card of the person with this id as `change` makes it of the one kept now (null: none yet), with the line at
   * the end of its history.
   *
   * @throws ConflictError when its history grew since it was opened; whatever `change` throws. Then nothing is kept.
   */
  change(opened: Opened, change: (held: KeptCard | null) => ChangedCard): Promise<KeptCard>;
}

/** A note on a person, and when it was last written. */
export interface PersonNote {
  readonly text: string;
  readonly at: string;
}

/** The notes of a workspace: each asked for by its author's address alone. */
export interface NotesStore {
  /** The notes this author keeps, by the person each is on. */
  of(author: string): Promise<Readonly<Record<string, PersonNote>>>;
  /** Keep this author's note on the person in place of the one before; null: none any more. */
  keep(author: string, person: string, note: PersonNote | null): Promise<void>;
}

/** The stores of all of it. */
export interface PeopleStores {
  readonly timeOff: TimeOffStore;
  readonly cards: CardsStore;
  readonly notes: NotesStore;
}
