// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of time off need from outside: the time off a workspace keeps, and what came from its calendars. */
import type { KeptTimeOff } from '@vikha/domain';
import type { MovedTimeOff } from '../domain/keepingTimeOff.ts';
import type { TakenEvent, TakenIn } from '../domain/takingIn.ts';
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
}

/** The events a workspace took in from its calendars. */
export interface TakenEventsStore {
  /** What was taken in from the calendar of this key; null when it was never read. */
  taken(calendar: string): Promise<readonly TakenEvent[] | null>;
  /**
   * Keep that the calendar of this key was read and what was taken in from it now, each time off that begins with the
   * first line of its history: all of it or nothing.
   */
  take(calendar: string, found: readonly TakenIn[]): Promise<void>;
}
