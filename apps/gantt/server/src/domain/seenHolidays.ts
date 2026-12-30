// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How much of the public holidays a person is sent.
 *
 * @remarks
 * Whoever sees others' cards, the load counted from them or the settings that change them, or arranges the time off
 * counted without them, gets each country's list, the workspace's country and what it changed; so does a person of the plan, whose own
 * days off they are. Anyone else, a
 * client, gets only the days the workspace itself is off, as days of its own: the days it has to answer are counted
 * without them, and nothing says whose country they come from.
 *
 * @security every plan sent - where the workspace and its people are leaves only to those who see people
 */
import { NO_HOLIDAYS, type GanttPlan, type PublicHoliday, type PublicHolidays } from '@vikha/domain';
import { byKeys } from './days.ts';
import type { Rights } from './rights.ts';

/** The days everyone of the workspace's country is off, by day: its list without the days it works on, and its own. */
function workspaceDays({ country, lists, off, own }: PublicHolidays): PublicHoliday[] {
  const changed = new Set([...off, ...own.map(({ date }) => date)]);
  const listed = (lists[country] ?? []).filter(({ date }) => !changed.has(date));
  return [...listed, ...own].sort(byKeys(({ date }) => [date]));
}

/** Whether the viewer is sent the public holidays whole. */
function isWhole(rights: Rights): boolean {
  const isSeeing = (['people', 'load', 'settings'] as const).some((kind) => rights.mayOthers(kind, 'see'));
  const isArranging = (['decide', 'change'] as const).some((act) => rights.mayOthers('timeOff', act));
  return rights.person !== null || isSeeing || isArranging;
}

/** The plan with its public holidays as far as the viewer may see them. */
export function withHolidaysSeen(plan: GanttPlan, rights: Rights): GanttPlan {
  const { holidays } = plan;
  if (holidays === undefined || isWhole(rights)) return plan;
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
