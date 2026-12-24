// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How much of the public holidays a person is sent.
 *
 * @remarks
 * Whoever sees people, the load counted from them or the settings that change them, or edits the time off counted without
 * them, gets each country's list, the workspace's country and what it changed; so does a person of the plan, whose own
 * days off they are. Anyone else, a
 * client, gets only the days the workspace itself is off, as days of its own: the days it has to answer are counted
 * without them, and nothing says whose country they come from.
 *
 * @security every plan sent - where the workspace and its people are leaves only to those who see people
 */
import { NO_HOLIDAYS, type GanttPlan, type PublicHoliday, type PublicHolidays } from '@vikha/domain';
import { byKeys } from './days.ts';
import type { Looking } from './looking.ts';

/** The days everyone of the workspace's country is off, by day: its list without the days it works on, and its own. */
function workspaceDays({ country, lists, off, own }: PublicHolidays): PublicHoliday[] {
  const changed = new Set([...off, ...own.map(({ date }) => date)]);
  const listed = (lists[country] ?? []).filter(({ date }) => !changed.has(date));
  return [...listed, ...own].sort(byKeys(({ date }) => [date]));
}

/** Whether the viewer is sent the public holidays whole. */
function isWhole({ access, person }: Looking): boolean {
  const { people, load, settings, timeOff } = access.areas;
  return person !== null || timeOff === 'edit' || [people, load, settings].some((level) => level !== 'none');
}

/** The plan with its public holidays as far as the viewer may see them. */
export function withHolidaysSeen(plan: GanttPlan, viewer: Looking): GanttPlan {
  const { holidays } = plan;
  if (holidays === undefined || isWhole(viewer)) return plan;
  return { ...plan, holidays: { country: NO_HOLIDAYS, lists: {}, off: [], own: workspaceDays(holidays) } };
}

/** The plan with the lists only of the countries its workspace and its people have: what an agent reads. */
export function withHolidaysInUse(plan: GanttPlan): GanttPlan {
  const { holidays, people } = plan;
  if (holidays === undefined) return plan;
  const used = new Set([
    holidays.country,
    ...people.flatMap(({ countries = [] }) => countries.map(({ country }) => country)),
  ]);
  const lists = Object.fromEntries(Object.entries(holidays.lists).filter(([code]) => used.has(code)));
  return { ...plan, holidays: { ...holidays, lists } };
}
