// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the team's calendar through the local server (`POST` and `GET /api/workspace/calendar`,
 * `apps/gantt/server/src/interface/teamCalendar.ts`) as the page's CalendarAccounts.
 *
 * @remarks
 * The begin answers `{"url"}`, over https, and the read `{"account", "calendars"}`. What the server refuses to connect
 * (404 nothing was given, 409 this copy connects none, 422 the account gave nothing) is a {@link RequestRefusedError}
 * with its reason; any other failure rejects as every answer does.
 */
import type { OfferedCalendars } from '@vikha/domain';
import { RequestRefusedError } from '../application/ports.ts';
import type { CalendarAccounts } from '../application/teamCalendar.ts';
import { offeredCalendarsOf } from './calendarAnswer.ts';
import { answered, readRequest, textOf, type Fetch, type Reply } from './serverAnswer.ts';

/** Where a calendar is connected. */
const PATH = '/api/workspace/calendar';

/** The statuses that say why nothing is connected. */
const REFUSED = new Set([404, 409, 422]);

/** What the reply holds, as `read` takes it; rejects with the server's reason when it refused or holds nothing of it. */
async function heldIn<T>(reply: Reply, read: (answer: unknown) => T | null): Promise<T> {
  let held: T[] = [];
  const isReadable = (answer: { error?: string }): answer is { error?: string } => {
    const taken = read(answer);
    held = taken === null ? [] : [taken];
    return taken !== null;
  };
  await answered(reply, isReadable).catch((failure: unknown) => {
    const isRefusal = REFUSED.has(reply.status) && failure instanceof Error;
    throw isRefusal ? new RequestRefusedError(failure.message) : failure;
  });
  const [value] = held;
  if (value === undefined) throw new Error('The server said nothing of the calendar');
  return value;
}

/** The service's page an answer names, over https; null when it names none. */
function pageOf(answer: unknown): string | null {
  const url = textOf(answer, 'url');
  return url?.startsWith('https://') === true ? url : null;
}

/** POST begins, GET reads what the account offers. */
export function httpTeamCalendar(fetchFn: Fetch<'GET' | 'POST'>): CalendarAccounts {
  return {
    begin: async () => heldIn(await fetchFn(PATH, readRequest('POST')), pageOf),
    offered: async (): Promise<OfferedCalendars> => heldIn(await fetchFn(PATH, readRequest('GET')), offeredCalendarsOf),
  };
}
