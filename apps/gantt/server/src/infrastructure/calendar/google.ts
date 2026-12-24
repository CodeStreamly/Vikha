// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's time off calendar through the Google Calendar API.
 *
 * @remarks
 * Why not its secret iCal address: an iCal event carries no creator, so an event whose title names nobody could not
 * be given to a person. The API says who created each event (`creator.email`) and when a timed event starts and
 * ends, so part of a day counts as hours. Access is the PM's own Google account, read only, through the OAuth
 * desktop client of the workspace's own Google Cloud project; `authorize-calendar` saves the consent once
 * (`consent.ts`) and the server reads with it, refreshing the access token itself.
 *
 * The API answers each event with its status, summary, creator's email, and its start and end as a day or a moment
 * (RFC 3339 with an offset), a page at a time with the token of the next. An all-day event's end day is the day after
 * its last day.
 */
import { z } from 'zod';
import type { TimeOffCalendar } from '../../application/ports.ts';
import type { TimeOff } from '../../domain/timeOff.ts';
import { body, type Send } from '../http.ts';
import { parsed } from '../parse.ts';
import type { GoogleToken } from './token.ts';
import { allDayOff, timedOff } from './spans.ts';

/** The events of a calendar. */
const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/';

/** Only what the chart reads of each event. */
const FIELDS = 'items(id,status,summary,creator/email,start,end),nextPageToken';

/** Seconds the calendar is waited for. */
const TIMEOUT = 20;

/** When an event starts or ends: a day, or a moment. */
const TIME = z.object({ date: z.string().optional(), dateTime: z.string().optional() });

/** One event of the API. */
const EVENT = z.object({
  ...{ id: z.string(), start: TIME, end: TIME },
  status: z.string().default('confirmed'),
  summary: z.string().default(''),
  creator: z.object({ email: z.string().default('') }).default({ email: '' }),
});

/** A page of events. */
const PAGE = z.object({ items: z.array(EVENT).default([]), nextPageToken: z.string().nullable().optional() });

/** One event of the API. */
type Event = z.infer<typeof EVENT>;

/** One event as the days it covers, or null when it is cancelled or has neither a day nor a time. */
function eventOff(event: Event, zone: string): TimeOff | null {
  if (event.status === 'cancelled') return null;
  const about = { id: event.id, summary: event.summary, creator: event.creator.email.toLowerCase() };
  const { start, end } = event;
  if (start.dateTime !== undefined && end.dateTime !== undefined) {
    return timedOff(about, { start: new Date(start.dateTime), end: new Date(end.dateTime) }, zone);
  }
  if (start.date !== undefined && end.date !== undefined) return allDayOff(about, start.date, end.date);
  return null;
}

/** The calendar with this id, read as the PM (`GET .../calendars/<id>/events?singleEvents=true`). */
export class GoogleCalendar implements TimeOffCalendar {
  readonly key: string;
  readonly #url: string;
  readonly #token: GoogleToken;
  readonly #send: Send;
  readonly #zone: string;

  /** The calendar with this id, read with this token and sender, its days in this zone. */
  constructor(calendarId: string, token: GoogleToken, zone: string) {
    this.key = calendarId;
    this.#url = `${EVENTS}${encodeURIComponent(calendarId)}/events`;
    this.#token = token;
    this.#send = token.send;
    this.#zone = zone;
  }

  /** Every event over every page, as time off. */
  async events(): Promise<TimeOff[]> {
    const found: TimeOff[] = [];
    let token = '';
    do {
      const params = new URLSearchParams({ singleEvents: 'true', maxResults: '2500', fields: FIELDS });
      if (token !== '') params.set('pageToken', token);
      const url = `${this.#url}?${params.toString()}`;
      const headers = { Authorization: `Bearer ${await this.#token.access()}` };
      const page = parsed(PAGE, body(await this.#send({ method: 'GET', url, headers, timeout: TIMEOUT }), url));
      found.push(...page.items.map((event) => eventOff(event, this.#zone)).filter((off) => off !== null));
      token = page.nextPageToken ?? '';
    } while (token !== '');
    return found;
  }
}
