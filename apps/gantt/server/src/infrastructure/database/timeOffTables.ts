// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of the time off kept in Vikha: each as it stands now, and every step of its history.
 *
 * @remarks
 * The team's calendar left a column and two tables behind it, which nothing here reads or writes: `time_off.source`,
 * `calendars` and `calendar_events`. The release before does, so they stay until a later one drops them
 * (the migration `team_calendar_gone`).
 */
import type { TimeOffKind, TimeOffLineKind, TimeOffState } from '@vikha/domain';
import type { ColumnType } from 'kysely';
import type { ChangingColumns, HistoryColumns } from './updateTables.ts';

/** One time off of a person as it stands now. */
interface TimeOffTable extends ChangingColumns {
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
}

/** One step of a time off, at its place in its history. */
interface TimeOffLogTable extends HistoryColumns {
  time_off_id: string;
  /** The days, the hours, the kind and the note before a change of them, as JSON; null on any other line. */
  terms_before: ColumnType<unknown, string | null, string | null>;
  /** What the team's calendar did; null on a step a person made and on a line kept before this was. */
  kind: TimeOffLineKind | null;
}

/** The tables of the time off by name. */
export interface TimeOffTables {
  time_off: TimeOffTable;
  time_off_log: TimeOffLogTable;
}
