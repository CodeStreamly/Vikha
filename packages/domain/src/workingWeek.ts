// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's working week: which days they work and how many hours on each.
 *
 * @remarks
 * The design system's `GanttWeek`. A week set for a person counts from its day until the next one's, so what was before
 * it stays as it was. Before the first, and for a person with none, they work Monday to Friday: their hours a month from
 * Settings spread over each month's working days, else a fifth of their weekly norm, eight hours for a person with none.
 */
import { dayNumber, isWeekend, mondayOf, monthOf, workingDays } from './days.ts';
import type { GanttPerson } from './plan.ts';

/** What of a person their working days read. */
export type Worker = Pick<GanttPerson, 'id' | 'norm' | 'weeks'>;

/** A person's working days, each asked for by its day number; the hours only of a day they work. */
export interface Workdays {
  /** Whether they work that day. */
  readonly isOn: (day: number) => boolean;
  /** The hours they have for work that day. */
  readonly hoursOn: (day: number) => number;
  /** The most hours an absence for part of that day takes. */
  readonly longestOn: (day: number) => number;
}

/** Working days in a week nobody set: Monday to Friday. */
const WORKDAYS = 5;

/** The weekly norm of a person who has none of their own. */
const USUAL_NORM = 40;

/** The hours a day has in the week set for the person then; null when none was set. */
function ownHoursOf({ weeks = [] }: Worker): (day: number) => number | null {
  const latestFirst = weeks
    .map(({ from, hours }) => ({ from: dayNumber(from), hours }))
    .sort((one, other) => other.from - one.from);
  return (day) => {
    const week = latestFirst.find(({ from }) => from <= day);
    return week === undefined ? null : (week.hours[day - mondayOf(day)] ?? 0);
  };
}

/** The person's working days, with their hours a month when Settings sets them (`hoursMonth`). */
export function workdaysOf(person: Worker, hoursMonth: number | undefined): Workdays {
  const own = ownHoursOf(person);
  const usual = (person.norm > 0 ? person.norm : USUAL_NORM) / WORKDAYS;
  const shared = (day: number): number =>
    hoursMonth === undefined ? usual : hoursMonth / workingDays(...monthOf(day));
  return {
    isOn: (day) => {
      const hours = own(day);
      return hours === null ? !isWeekend(day) : hours > 0;
    },
    hoursOn: (day) => own(day) ?? shared(day),
    longestOn: (day) => own(day) ?? usual,
  };
}
