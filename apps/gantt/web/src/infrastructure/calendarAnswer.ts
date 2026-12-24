// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's calendar (#427) as the server answers it, in the settings and while it is being connected, narrowed from
 * `unknown`.
 */
import type { AccountCalendar, OfferedCalendar, OfferedCalendars, TeamCalendar } from '@vikha/domain';
import { everyOf, fieldOf, isTextOrNull, namedOf, oneOf, textOf } from './serverAnswer.ts';

/** A calendar of the account a value holds; null when it is not one. */
function calendarOf(value: unknown): AccountCalendar | null {
  const [named, right] = [namedOf(value), oneOf(['write', 'read'], fieldOf(value, 'right'))];
  return named === null || right === null ? null : { ...named, right };
}

/** A calendar offered a value holds, with how much time off it would begin; null when it is not one. */
function offeredOf(value: unknown): OfferedCalendar | null {
  const [calendar, events] = [calendarOf(value), fieldOf(value, 'events')];
  return calendar === null || typeof events !== 'number' ? null : { ...calendar, events };
}

/** What an account offers, as a value holds it; null when it does not. */
export function offeredCalendarsOf(value: unknown): OfferedCalendars | null {
  const [account, calendars] = [textOf(value, 'account'), everyOf(fieldOf(value, 'calendars'), offeredOf)];
  return account === null || calendars === null ? null : { account, calendars };
}

/** Why the calendar a value holds does not answer, null when it does; undefined when the value does not say. */
function whyOf(value: unknown): TeamCalendar['why'] | undefined {
  const why = fieldOf(value, 'why');
  return why === null || why === 'down' ? why : undefined;
}

/** How the exchange with the calendar a value holds stands; null when the value does not say. */
function stateOf(value: unknown): Pick<TeamCalendar, 'syncedAt' | 'why' | 'unwritten'> | null {
  const [syncedAt, why, unwritten] = [fieldOf(value, 'syncedAt'), whyOf(value), fieldOf(value, 'unwritten')];
  const isSaid = isTextOrNull(syncedAt) && why !== undefined && typeof unwritten === 'number';
  return isSaid ? { syncedAt, why, unwritten } : null;
}

/** The connected calendar a value holds, null for none; undefined when it is not one. */
export function teamCalendarOf(value: unknown): TeamCalendar | null | undefined {
  if (value === null) return null;
  const [account, id] = [textOf(value, 'account'), textOf(value, 'id')];
  const calendars = everyOf(fieldOf(value, 'calendars'), calendarOf);
  const state = stateOf(value);
  if (account === null || id === null || calendars === null || state === null) return undefined;
  return { account, id, calendars, ...state };
}
