// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What connecting the team's calendar needs from outside: the accounts people let Vikha into, with their calendars. */
import type { CalendarGrant } from '../domain/connectedCalendar.ts';
import type { SignInAnswer, SignInAsked, SignInProof } from './signInPorts.ts';
import type { SignInReturns } from './signInReturns.ts';
import type { TimeOffCalendar } from './timeOffPorts.ts';

/** Why an account's calendars did not reach Vikha, as a fixed word beside the reason. */
type CalendarRefusal = 'cancelled' | 'notAllowed' | 'noCalendars' | 'failed';

/** Why there is nothing to connect: the word for it, and the reason for the person. */
export interface CalendarRefused {
  readonly ok: false;
  readonly why: CalendarRefusal;
  readonly reason: string;
}

/** What came of asking an account: what it gave, or why it gave nothing. */
export type CalendarsGiven = { readonly ok: true; readonly grant: CalendarGrant } | CalendarRefused;

/** The calendar service, asked with the copy's own client. */
export interface CalendarAccounts {
  /** The id of the copy's client the accounts let in. */
  readonly client: string;
  /** The one address its answers come to, and the states that lead them on. */
  readonly returns: SignInReturns;
  /** Where the browser goes for an account to let Vikha in. */
  startUrl(asked: SignInAsked): string;
  /** What the account gave for the answer its browser brought, proven by what it was asked with. */
  given(answer: SignInAnswer, proof: SignInProof): Promise<CalendarsGiven>;
  /** The account's calendar with this id, reached with the account's key, its days in this time zone. */
  opened(key: string, id: string, zone: string): Required<TimeOffCalendar>;
}
