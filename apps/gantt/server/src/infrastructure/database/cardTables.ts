// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tables of what is kept on people: their cards, every change of one, and the notes on them. */
import type { CardAgreement } from '@vikha/domain';
import type { ColumnType, Generated } from 'kysely';

/** The card of one person as it stands now. */
interface PersonCardsTable {
  id: Generated<string>;
  /** The workspace the row belongs to. */
  workspace_id: string;
  person: string;
  role: string;
  email: string;
  chat: string;
  time_zone: string;
  contract: CardAgreement['contract'];
  contract_from: string | null;
  contract_to: string | null;
  terms: string;
  /** The working weeks set for them, as a list in JSON. */
  weeks: ColumnType<unknown, string, string>;
  /** The countries set for them, as a list in JSON. */
  countries: ColumnType<unknown, string, string>;
  /** Their days of leave a year, as a decimal text; null: not counted. */
  leave_days: ColumnType<string | null, number | null, number | null>;
  created_at: Generated<string>;
  updated_at: string | null;
}

/** One change of a card, at its place in its history. */
interface PersonCardLogTable {
  id: Generated<string>;
  workspace_id: string;
  person: string;
  position: number;
  at: string;
  by_person: string;
  action: string;
  summary: string;
  comment: string;
  /** Each field the change gave a new value, as it was before, as JSON. */
  fields_before: ColumnType<unknown, string, string>;
  created_at: Generated<string>;
}

/** One note a member keeps on a person for themself alone. */
interface PersonNotesTable {
  id: Generated<string>;
  workspace_id: string;
  author: string;
  person: string;
  note: string;
  written_at: string;
  created_at: Generated<string>;
  updated_at: string | null;
}

/** The tables of the cards and the notes by name. */
export interface CardTables {
  person_cards: PersonCardsTable;
  person_card_log: PersonCardLogTable;
  person_notes: PersonNotesTable;
}
