// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's calendar as an account connected it (#427): the account's calendars, the one chosen, how its last reading
 * went, and what the settings' window asks of it.
 *
 * @remarks
 * The key the calendar is reached with is in none of these shapes: it never leaves the server.
 */

/** A calendar of the connected account, and whether Vikha may write into it or only read it. */
export interface AccountCalendar {
  readonly id: string;
  readonly name: string;
  readonly right: 'write' | 'read';
}

/** A calendar offered while connecting, with how much time off its first reading would begin. */
export interface OfferedCalendar extends AccountCalendar {
  readonly events: number;
}

/** What an account that has just let Vikha in offers: whose it is, and the calendars Vikha may read. */
export interface OfferedCalendars {
  readonly account: string;
  readonly calendars: readonly OfferedCalendar[];
}

/** The team's calendar as the settings show it. */
export interface TeamCalendar {
  /** The connected account's address. */
  readonly account: string;
  /** The id of the calendar chosen. */
  readonly id: string;
  /** The account's calendars for whoever connected it, the chosen one alone for anybody else. */
  readonly calendars: readonly AccountCalendar[];
  /** When it was last read, `2026-12-03T14:05` in the team's time; null until it was read once. */
  readonly syncedAt: string | null;
  /** Why it is not exchanged with now: `down` while it does not answer; null when it does. */
  readonly why: 'down' | null;
  /** How much time off the calendar does not show as Vikha keeps it. */
  readonly unwritten: number;
}

/** The team's calendar as a save of the settings asks for it. */
export interface TeamCalendarAsked {
  readonly account: string;
  readonly id: string;
  /** Whether the account was let in again since the settings were read, so what it gave now takes the place of the kept. */
  readonly again: boolean;
}
