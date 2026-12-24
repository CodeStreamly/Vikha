// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Google accounts let in to their calendars (#427): the consent asked with the copy's own client, the calendars of the
 * account that gave it, and each of them read with the account's key.
 *
 * @remarks
 * The scopes are the least that lists the account's calendars and writes events: `calendar.calendarlist.readonly` and
 * `calendar.events`, with `openid email` for whose account it is. `access_type=offline` with `prompt=consent` gives a
 * refresh token each time, which is the account's key; without the second Google gives it once only. A person may
 * untick a scope on Google's page, so what was granted is checked. A calendar whose events the account may not read
 * (`freeBusyReader`) is not offered.
 *
 * @security the account's key - given to the use case that seals it, sent to Google's token endpoint and nowhere else
 */
import { buildAuthorizationUrl, type Configuration, type CustomFetch } from 'openid-client';
import type { AccountCalendar } from '@vikha/domain';
import { z } from 'zod';
import { NO_CALENDARS } from '../../application/calendarConnecting.ts';
import type { CalendarAccounts, CalendarRefused, CalendarsGiven, TimeOffCalendar } from '../../application/ports.ts';
import type { KeptClient, SignInAnswer, SignInAsked, SignInProof } from '../../application/signInPorts.ts';
import type { SignInReturns } from '../../application/signInReturns.ts';
import { askedWith, ownFetch, TOKEN_ENDPOINT, tokensFor, UNREADABLE } from '../google/asking.ts';
import { CLAIMS } from '../google/claims.ts';
import { fetchSend, HttpStatusError, type Send } from '../http.ts';
import { everyItem } from './pages.ts';
import { GoogleToken } from './token.ts';
import { writtenCalendar } from './written.ts';

/** What an account is asked for beside who it is: its list of calendars, and the events of each. */
const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

/** The calendars of an account. */
const LIST = 'https://www.googleapis.com/calendar/v3/users/me/calendarList';

/** Only what is read of each calendar. */
const FIELDS = 'items(id,summary,summaryOverride,accessRole,deleted),nextPageToken';

/** One calendar of the list. */
const CALENDAR = z.object({
  id: z.string(),
  summary: z.string().default(''),
  summaryOverride: z.string().optional(),
  accessRole: z.string(),
  deleted: z.boolean().default(false),
});

/** What Vikha may do with a calendar, by the account's role in it; a role not named here opens no event. */
const RIGHTS: ReadonlyMap<string, AccountCalendar['right']> = new Map([
  ['owner', 'write'],
  ['writer', 'write'],
  ['writerWithoutPrivateAccess', 'write'],
  ['reader', 'read'],
]);

/** The person did not allow both of the scopes. */
const NOT_ALLOWED: CalendarRefused = {
  ok: false,
  why: 'notAllowed',
  reason: 'Vikha was not let in to the calendars; connect again and allow both the list of calendars and their events',
};

/** Google refuses the calendars themselves: the copy's project may not ask for them. */
const TURNED_OFF =
  'Google refused the calendars; turn on the Google Calendar API in the project of this copy’s Google client, then connect again';

/** An account's calendars could not be had, for this reason. */
function failed(reason: string): CalendarRefused {
  return { ok: false, why: 'failed', reason };
}

/** The calendar in Vikha's words; none when it is deleted or its events may not be read. */
function offeredOf({ id, summary, summaryOverride, accessRole, deleted }: z.infer<typeof CALENDAR>): AccountCalendar[] {
  const right = RIGHTS.get(accessRole);
  return right === undefined || deleted ? [] : [{ id, name: summaryOverride ?? summary, right }];
}

/** Whether every scope of the calendars is among those granted, a text parted by spaces. */
function isAllowed(granted: string | undefined): boolean {
  const scopes = new Set(granted?.split(' '));
  return CALENDAR_SCOPES.every((scope) => scopes.has(scope));
}

/** How Google is reached: the library's `fetch`, and the sender the calendars are read with. */
interface Reached {
  readonly fetcher: CustomFetch;
  readonly send: Send;
}

/** Google's accounts and their calendars, asked with the copy's own client. */
export class GoogleAccounts implements CalendarAccounts {
  readonly client: string;
  readonly returns: SignInReturns;
  readonly #kept: KeptClient;
  readonly #config: Configuration;
  readonly #send: Send;

  /** With this client, its answers coming to these addresses. */
  constructor(client: KeptClient, returns: SignInReturns, reached: Reached = { fetcher: ownFetch, send: fetchSend }) {
    this.client = client.id;
    this.returns = returns;
    this.#kept = client;
    this.#config = askedWith(client, reached.fetcher);
    this.#send = reached.send;
  }

  /** Google's page where a person chooses the account and allows both scopes. */
  startUrl({ challenge, state, nonce }: SignInAsked): string {
    return buildAuthorizationUrl(this.#config, {
      redirect_uri: this.returns.registered(),
      scope: ['openid', 'email', ...CALENDAR_SCOPES].join(' '),
      access_type: 'offline',
      prompt: 'consent select_account',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      nonce,
    }).toString();
  }

  /** The account that came back, its key and its calendars; else why there are none. */
  async given(answer: SignInAnswer, proof: SignInProof): Promise<CalendarsGiven> {
    if (this.#kept.secret() === null) return failed(UNREADABLE);
    const came = await tokensFor(this.#config, answer, proof);
    if (!came.ok) return failed(came.reason);
    const { scope, access_token: access, refresh_token: key } = came.tokens;
    if (!isAllowed(scope)) return NOT_ALLOWED;
    if (key === undefined) return failed('Google gave no lasting access to the calendars; connect again');
    const calendars = await this.#calendars(access);
    if (calendars === null) return failed(TURNED_OFF);
    if (calendars.length === 0) return NO_CALENDARS;
    const { email } = CLAIMS.parse(came.tokens.claims());
    return { ok: true, grant: { account: email, client: this.client, calendars, key } };
  }

  /** The account's calendars whose events may be read with this access; null when Google refuses them to the copy. */
  async #calendars(access: string): Promise<AccountCalendar[] | null> {
    const token = { access: () => Promise.resolve(access) };
    const list = { url: LIST, params: { maxResults: '250', fields: FIELDS }, token, send: this.#send };
    try {
      return (await everyItem(list, CALENDAR)).flatMap(offeredOf);
    } catch (error: unknown) {
      if (error instanceof HttpStatusError && error.status === 403) return null;
      throw error;
    }
  }

  /** The calendar with this id, as the account with this key; it does not answer while the client's secret cannot be read. */
  opened(key: string, id: string, zone: string): Required<TimeOffCalendar> {
    const secret = this.#kept.secret();
    if (secret === null) {
      const unread = (): Promise<never> => Promise.reject(new Error(UNREADABLE));
      return { key: id, events: unread, change: unread };
    }
    const consent = {
      refresh_token: key,
      client_id: this.client,
      client_secret: secret,
      token_uri: TOKEN_ENDPOINT,
    };
    return writtenCalendar(id, new GoogleToken(consent, this.#send), zone);
  }
}
