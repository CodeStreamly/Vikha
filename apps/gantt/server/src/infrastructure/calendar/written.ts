// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A Google calendar Vikha writes into (#427): its events read as `google.ts` reads them, and each change of them sent
 * at once.
 *
 * @remarks
 * An event of Vikha's covers whole days, leaves the person's hours free for others to see, and reminds nobody; whoever
 * is on somebody else's event that goes is sent no letter. An id used before answers 409, for an event that was deleted
 * too, and the event is then put whole in its place, which brings a deleted one back. An event that is gone already
 * answers 404 or 410. What Google refuses is refused for good (400, 403); no access, too many requests and a fault of
 * its own are not answers about the event.
 */
import type { TimeOffCalendar } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import type { AwayEvent, EventChange } from '../../domain/shownTimeOff.ts';
import { HttpStatusError, type HttpRequest } from '../http.ts';
import { eventsUrl, GoogleCalendar } from './google.ts';
import { ownEventId } from './ownEvents.ts';
import type { GoogleToken } from './token.ts';

/** Seconds an answer to a change is waited for. */
const TIMEOUT = 20;

/** A change as Google is asked for it: what to do, to which event (none: a new one), and the event. */
interface Asked extends Pick<HttpRequest, 'method' | 'body'> {
  readonly event?: string;
}

/** Asks for a change; the status it is answered with. */
type Ask = (asked: Asked) => Promise<number>;

/** The event as Google keeps it: its end is the day after its last. */
function bodyOf({ off, title, first, last }: AwayEvent): string {
  const days = { start: { date: first }, end: { date: addDays(last, 1) } };
  const quiet = { transparency: 'transparent', reminders: { useDefault: false } };
  return JSON.stringify({ id: ownEventId(off), summary: title, status: 'confirmed', ...days, ...quiet });
}

/** Asking for changes of the calendar at this address with this access; nobody is written to about them. */
function askingOf(url: string, token: GoogleToken): Ask {
  return async ({ method, event, body }) => {
    const at = `${event === undefined ? url : `${url}/${encodeURIComponent(event)}`}?sendUpdates=none`;
    const headers = { Authorization: `Bearer ${await token.access()}`, 'Content-Type': 'application/json' };
    const asked = { method, url: at, headers, timeout: TIMEOUT, ...(body === undefined ? {} : { body }) };
    const { status } = await token.send(asked);
    if (status === 401 || status === 429 || status >= 500) throw new HttpStatusError(status, new URL(url).origin);
    return status;
  };
}

/** Make the change; whether it was made. */
async function made(change: EventChange, ask: Ask): Promise<boolean> {
  if (change.kind === 'remove') {
    const status = await ask({ method: 'DELETE', event: change.event });
    return status < 400 || status === 404 || status === 410;
  }
  const body = bodyOf(change.away);
  const status = await ask({ method: 'POST', body });
  if (status !== 409) return status < 400;
  return (await ask({ method: 'PUT', event: ownEventId(change.away.off), body })) < 400;
}

/** The calendar with this id, read and written with this token, its days in this zone. */
export function writtenCalendar(id: string, token: GoogleToken, zone: string): Required<TimeOffCalendar> {
  const [read, ask] = [new GoogleCalendar(id, token, zone), askingOf(eventsUrl(id), token)];
  return { key: id, events: () => read.events(), change: (change) => made(change, ask) };
}
