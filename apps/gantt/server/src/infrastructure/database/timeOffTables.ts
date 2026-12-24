// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tables of the time off kept in Vikha: each as it stands now, and every step of its history. */
import type { TimeOffKind, TimeOffState } from '@vikha/domain';
import type { ColumnType, Generated } from 'kysely';

/** One time off of a person as it stands now. */
interface TimeOffTable {
  id: Generated<string>;
  /** The workspace the row belongs to. */
  workspace_id: string;
  person: string;
  first_day: string;
  last_day: string;
  hours: ColumnType<string | null, number | null, number | null>;
  kind: TimeOffKind;
  note: string;
  state: TimeOffState;
  reason: string;
  asked_on: string;
  decided_by: string | null;
  created_at: Generated<string>;
  updated_at: string | null;
}

/** One step of a time off, at its place in its history. */
interface TimeOffLogTable {
  id: Generated<string>;
  workspace_id: string;
  time_off_id: string;
  position: number;
  at: string;
  by_person: string;
  action: string;
  summary: string;
  comment: string;
  /** The days, the hours, the kind and the note before a change of them, as JSON; null on any other line. */
  terms_before: ColumnType<unknown, string | null, string | null>;
  created_at: Generated<string>;
}

/** The tables of the time off by name. */
export interface TimeOffTables {
  time_off: TimeOffTable;
  time_off_log: TimeOffLogTable;
}
