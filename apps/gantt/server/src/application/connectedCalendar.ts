// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The calendar a workspace keeps connected (#427), reached at each call through the service as it is then. */
import type { KeptCalendar } from '../domain/connectedCalendar.ts';
import type { CalendarAccounts, TimeOffCalendar } from './ports.ts';

/** A calendar opened, and the service it was opened through. */
interface Held {
  readonly service: CalendarAccounts;
  readonly calendar: Required<TimeOffCalendar>;
}

/**
 * The connected calendar, its days in this time zone, through the service there is at each call (null: the copy has no
 * client to ask it with).
 *
 * @remarks
 * It is opened once for each service, so the access its key gives is asked for once and not for every event. One whose
 * account may only read it refuses every change, and is not asked.
 */
export function connectedCalendar(
  { connected, key }: KeptCalendar,
  accounts: () => CalendarAccounts | null,
  zone: string,
): Required<TimeOffCalendar> {
  const { id, client, calendars } = connected;
  const isWritten = calendars.some((calendar) => calendar.id === id && calendar.right === 'write');
  let held: Held | null = null;
  const opened = (): Required<TimeOffCalendar> => {
    const service = accounts();
    if (service?.client !== client) {
      throw new Error('the copy no longer has the sign-in client it was connected with; connect it again');
    }
    if (held?.service !== service) held = { service, calendar: service.opened(key, id, zone) };
    return held.calendar;
  };
  return {
    key: id,
    events: async () => opened().events(),
    change: async (change) => isWritten && opened().change(change),
  };
}
