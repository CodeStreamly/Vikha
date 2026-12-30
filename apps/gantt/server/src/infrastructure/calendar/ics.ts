// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The time off calendar read from its secret iCal address.
 *
 * @remarks
 * Only what the chart needs of RFC 5545 is read: the events, their summary, status, start and end. Folded lines
 * are joined; a time with `Z` is UTC, with a TZID in that zone, with neither in the team's zone. The iCal address
 * names no creator. An event is known by its `UID`, which the standard asks of each, with its `RECURRENCE-ID` when it
 * is one repeat changed apart.
 *
 * @security the address is the key to the calendar - the workspace's calendars are told apart by its digest
 */
import { createHash } from 'node:crypto';
import type { TimeOffCalendar } from '../../application/ports.ts';
import type { TimeOff } from '../../domain/timeOff.ts';
import { body, fetchSend, HTTP_TIMEOUT, withRetries, type HttpAnswer, type Send } from '../http.ts';
import { wallTime } from '../zone.ts';
import { allDayOff, timedOff } from './spans.ts';

/** One property: its value and its parameters as written, `TZID=Europe/Kyiv`. */
interface Property {
  readonly value: string;
  readonly params: readonly string[];
}

/** What begins the parameter that names a time zone. */
const ZONE_SAID = 'TZID=';

/** A date or a date with a time, as iCal writes it. */
const STAMP = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/u;

/** The lines of the text with folded lines joined. */
function unfolded(text: string): string[] {
  return text.replaceAll(/\r?\n[ \t]/gu, '').split(/\r?\n/u);
}

/** A content line as its name and property. */
function propertyOf(line: string): readonly [string, Property] {
  const colon = line.indexOf(':');
  const [name = '', ...params] = line.slice(0, colon).split(';');
  return [name.toUpperCase(), { value: line.slice(colon + 1), params }];
}

/** Every event as its properties, by name. */
function eventsOf(text: string): Map<string, Property>[] {
  const events: Map<string, Property>[] = [];
  let current: Map<string, Property> | null = null;
  for (const line of unfolded(text)) {
    if (line === 'BEGIN:VEVENT') current = new Map();
    else if (line === 'END:VEVENT' && current !== null) {
      events.push(current);
      current = null;
    } else if (current !== null && line.includes(':')) current.set(...propertyOf(line));
  }
  return events;
}

/** iCal text with its escapes read. */
function unescaped(text: string): string {
  return text.replaceAll(/\\([\x5c;,nN])/gu, (_found, sign: string) => (sign.toLowerCase() === 'n' ? '\n' : sign));
}

/** The time zone a property says its moment is in; undefined when it says none. */
function zoneOf({ params }: Property): string | undefined {
  return params.find((param) => param.startsWith(ZONE_SAID))?.slice(ZONE_SAID.length);
}

/** The moment of a wall time: UTC when it ends in `Z`, else in its TZID or the team's zone. */
function momentOf(wall: string, utc: boolean, zone: string): Date {
  return utc ? new Date(`${wall}Z`) : wallTime(wall, zone);
}

/** A day, `2026-11-23`, or a moment, of a DTSTART or DTEND; null when it is neither. */
function stampOf(property: Property, zone: string): string | Date | null {
  const parts = STAMP.exec(property.value.trim());
  if (parts === null) return null;
  const [, year, month, day, hour, minute, second, utc] = parts;
  const date = [year, month, day].join('-');
  if (hour === undefined) return date;
  return momentOf(`${date}T${[hour, minute, second].join(':')}`, utc === 'Z', zoneOf(property) ?? zone);
}

/** The start and the end of an event; the end is the start when it has none. */
function spanOf(event: ReadonlyMap<string, Property>, start: Property, zone: string): readonly [unknown, unknown] {
  const from = stampOf(start, zone);
  const end = event.get('DTEND');
  return [from, end === undefined ? from : stampOf(end, zone)];
}

/** The end day of an all-day event; its start when its end is not a day. */
function sameKind(end: unknown, start: string): string {
  return typeof end === 'string' ? end : start;
}

/** Whether the event counts: not cancelled. */
function counts(event: ReadonlyMap<string, Property>): boolean {
  return event.get('STATUS')?.value.toUpperCase() !== 'CANCELLED';
}

/** The SHA-256 of the text, hex. */
function digest(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** What the event is known by: the digest of its id, which may be of any length; of its start and title without one. */
function idOf(event: ReadonlyMap<string, Property>): string {
  const said = (name: string): string => event.get(name)?.value ?? '';
  const own = said('UID') || `${said('DTSTART')} ${said('SUMMARY')}`;
  return digest(`${own}\n${said('RECURRENCE-ID')}`);
}

/** One event as the days it covers, or null when it is cancelled or has no start. */
function offOf(event: ReadonlyMap<string, Property>, zone: string): TimeOff | null {
  const start = event.get('DTSTART');
  if (!counts(event) || start === undefined) return null;
  const [from, to] = spanOf(event, start, zone);
  const about = { id: idOf(event), summary: unescaped(event.get('SUMMARY')?.value ?? ''), creator: '' };
  if (from instanceof Date) return timedOff(about, { start: from, end: to instanceof Date ? to : from }, zone);
  return typeof from === 'string' ? allDayOff(about, from, sameKind(to, from)) : null;
}

/** Every event that is not cancelled, with the local days it covers and, inside one day, its hours. */
export function timeOffEvents(text: string, zone: string): TimeOff[] {
  return eventsOf(text)
    .map((event) => offOf(event, zone))
    .filter((off) => off !== null);
}

/** The calendar at its secret iCal address. */
export class IcsCalendar implements TimeOffCalendar {
  readonly key: string;
  readonly #url: string;
  readonly #zone: string;
  readonly #send: Send;

  /** The calendar at this address, read in this zone. */
  constructor(url: string, zone: string, send: Send = fetchSend) {
    this.key = digest(url);
    this.#url = url;
    this.#zone = zone;
    this.#send = send;
  }

  /**
   * Its events as time off.
   *
   * @throws Error when the address answers something else, such as a page that asks to sign in: read as a calendar of no
   * events, it would look as if every event were deleted.
   */
  async events(): Promise<TimeOff[]> {
    const text = body(await this.#answer(), this.#url);
    if (!text.includes('BEGIN:VCALENDAR')) throw new Error('its address answered no calendar');
    return timeOffEvents(text, this.#zone);
  }

  /**
   * What its address answers.
   *
   * @throws Error when it does not, in words of our own: the sender's may repeat the address.
   */
  async #answer(): Promise<HttpAnswer> {
    const request = { method: 'GET', url: this.#url, timeout: HTTP_TIMEOUT } as const;
    try {
      return await withRetries(() => this.#send(request), 'Time off calendar');
    } catch (error) {
      throw new Error('its address did not answer', { cause: error });
    }
  }
}
