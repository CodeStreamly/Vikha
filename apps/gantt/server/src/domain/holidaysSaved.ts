// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a workspace changes about public holidays, as a save of its settings leaves it: its country, the listed days it
 * works on, and the days off it adds for everyone.
 */
import { NO_HOLIDAYS, type WorkspaceHolidays } from '@vikha/domain';
import { byKeys } from './days.ts';
import { holidayLists } from './publicHolidays.ts';
import { RefusedError } from './recording.ts';

/** The public holidays of a workspace that said nothing of them: none. */
export function holidaysIn(kept: WorkspaceHolidays | undefined): WorkspaceHolidays {
  return kept ?? { country: NO_HOLIDAYS, off: [], own: [] };
}

/** The days off by the country's list, up to this day's year, without those worked on. */
function daysListed({ country, off }: WorkspaceHolidays, last: string): Set<string> {
  const listed = (holidayLists(last)[country] ?? []).map(({ date }) => date);
  return new Set(listed.filter((date) => !off.includes(date)));
}

/**
 * The public holidays as the save leaves them, the days by date, a day named twice among those worked on once.
 *
 * @throws RefusedError when a day is added twice, or one is added that is off already.
 */
export function holidaysSaved(asked: WorkspaceHolidays, held: WorkspaceHolidays): WorkspaceHolidays {
  const own = asked.own.map(({ date, name }) => ({ date, name })).sort(byKeys(({ date }) => [date]));
  const days = own.map(({ date }) => date);
  const kept = new Set(held.own.map(({ date }) => date));
  const last = days.at(-1);
  const listed = last === undefined ? new Set<string>() : daysListed(asked, last);
  const taken = days.find((date, place) => days.indexOf(date) !== place || (!kept.has(date) && listed.has(date)));
  if (taken !== undefined) throw new RefusedError(`${taken} is a day off already`);
  return { country: asked.country, off: [...new Set(asked.off)].sort(), own };
}
