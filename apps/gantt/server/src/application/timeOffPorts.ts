// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of time off need from outside: the time off a workspace keeps, and what came from its calendars. */
import type { KeptTimeOff } from '@vikha/domain';
import type { MovedTimeOff } from '../domain/keepingTimeOff.ts';
import type { EventChange } from '../domain/shownTimeOff.ts';
import type { LinkedEvent, TakenIn } from '../domain/takingIn.ts';
import type { TimeOff } from '../domain/timeOff.ts';
import type { Opened } from './paymentPorts.ts';

/** The time off of a workspace, each with its history; none is ever deleted by hand. */
export interface TimeOffStore {
  /** All of it, whatever it came to, by its first day and person. */
  all(): Promise<readonly KeptTimeOff[]>;
  /** Keep time off that begins, with the first line of its history; returns it with the id it is given. */
  add(begun: MovedTimeOff): Promise<KeptTimeOff>;
  /**
   * Keep the time off as `move` makes it of the one kept now, with the line at the end of its history.
   *
   * @throws ConflictError when it is no longer at the version it was opened on, or no longer kept; whatever `move`
   * throws. Then nothing is kept.
   */
  move(opened: Opened, move: (held: KeptTimeOff) => MovedTimeOff): Promise<KeptTimeOff>;
}

/** The team's time off calendar. */
export interface TimeOffCalendar {
  /** Which calendar it is, told apart from any other the workspace had; never a secret. */
  readonly key: string;
  /** Every event. */
  events(): Promise<readonly TimeOff[]>;
  /**
   * Make this change in it; false when it refuses the change.
   *
   * @remarks
   * Absent from a calendar Vikha only ever reads.
   *
   * @throws an Error when the calendar does not answer.
   */
  readonly change?: (change: EventChange) => Promise<boolean>;
}

/** When a calendar was read. */
export interface CalendarReadAt {
  /** The minute on the team's clock, `2026-12-03T14:05`, as people are told it. */
  readonly at: string;
  /** The second since the epoch, whole: which of two readings is the older, since the team's clock may be put back. */
  readonly moment: number;
}

/** What a workspace took in from a calendar so far. */
export interface CalendarTaken {
  /** When the calendar last answered, `2026-12-03T14:05` in the team's time; null when that was not kept. */
  readonly at: string | null;
  /** The second of that reading since the epoch; null when it was not kept. */
  readonly moment: number | null;
  readonly events: readonly LinkedEvent[];
}

/** The events a workspace took in from its calendars. */
export interface TakenEventsStore {
  /** What was taken in from the calendar of this key; null when it was never read. */
  taken(calendar: string): Promise<CalendarTaken | null>;
  /**
   * Keep that the calendar of this key was read then and what was taken in from it, each time off that begins with the
   * first line of its history: all of it or nothing, and nothing when a later reading was kept already.
   */
  take(calendar: string, found: readonly TakenIn[], when: CalendarReadAt): Promise<void>;
}
