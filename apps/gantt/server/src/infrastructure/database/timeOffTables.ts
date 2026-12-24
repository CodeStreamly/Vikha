// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of the time off kept in Vikha: each as it stands now, every step of its history, and what of it was taken
 * in from the team's calendars.
 */
import type { TimeOffKind, TimeOffLineKind, TimeOffState } from '@vikha/domain';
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
  /** The team's calendar when it came from there; null when a person entered it. */
  source: 'calendar' | null;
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
  /** What the team's calendar did; null on a step a person made and on a line kept before this was. */
  kind: TimeOffLineKind | null;
  created_at: Generated<string>;
}

/** One calendar the workspace's time off was read from. */
interface CalendarsTable {
  id: Generated<string>;
  workspace_id: string;
  calendar_key: string;
  /** When it last answered, in the team's time; null when that was before it was kept. */
  read_at: string | null;
  created_at: Generated<string>;
  updated_at: string | null;
}

/** One event of a calendar taken in for a person, and the time off it became. */
interface CalendarEventsTable {
  id: Generated<string>;
  workspace_id: string;
  calendar_id: string;
  event: string;
  person: string;
  time_off_id: string;
  created_at: Generated<string>;
}

/** The tables of the time off by name. */
export interface TimeOffTables {
  time_off: TimeOffTable;
  time_off_log: TimeOffLogTable;
  calendars: CalendarsTable;
  calendar_events: CalendarEventsTable;
}
