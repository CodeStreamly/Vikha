// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the team's calendar: what it holds and Vikha does not know yet is taken into the time off kept
 * (`domain/takingIn.ts`).
 *
 * @remarks
 * A calendar that cannot be read costs nothing kept: the plan says so in a note, and the time off stays as it is. A
 * calendar is not taken in before the tasks were pulled once, since the people they name are not known until then and
 * their events, there from the start, would have to wait for a decision.
 */
import type { GanttPerson } from '@vikha/domain';
import { takenIn } from '../domain/takingIn.ts';
import type { Team } from '../domain/team.ts';
import { TIME_OFF_NOTE, type TimeOff } from '../domain/timeOff.ts';
import type { Clock, TakenEventsStore, TaskSource, TimeOffCalendar, TimeOffStore } from './ports.ts';

/** What a calendar is read from and taken into: the calendar of the workspace, what came from it, the time off kept. */
export interface CalendarSources {
  readonly calendar: TimeOffCalendar;
  readonly taken: TakenEventsStore;
  readonly timeOff: Pick<TimeOffStore, 'all'>;
}

/** What a reading found: the events, null when nothing was read, and why not. */
export interface CalendarRead {
  readonly events: readonly TimeOff[] | null;
  readonly notes: readonly string[];
}

/** The calendar's events, or why they could not be read; nothing without a calendar. */
export async function readCalendar(from: CalendarSources | null | undefined): Promise<CalendarRead> {
  if (!from) return { events: null, notes: [] };
  try {
    return { events: await from.calendar.events(), notes: [] };
  } catch (error: unknown) {
    const why = error instanceof Error ? error.message : String(error);
    return { events: null, notes: [`${TIME_OFF_NOTE}${why}`] };
  }
}

/** What a reading is of: the team, the people of the plan, how the tasks that name them are pulled, and now. */
interface PlanRead {
  readonly team: Team;
  readonly people: readonly GanttPerson[];
  readonly tasks: Pick<TaskSource, 'pulledAt' | 'pullState'>;
  readonly clock: Clock;
}

/** Whether the people the tasks name are known: the tasks were pulled once, or there is nothing to pull. */
async function isPeopleKnown(tasks: PlanRead['tasks']): Promise<boolean> {
  return (await tasks.pulledAt()) !== '' || (await tasks.pullState()) === null;
}

/** Take in what was read and is not known yet, for these people of the plan. */
export async function takeIn(
  { calendar, taken, timeOff }: CalendarSources,
  events: readonly TimeOff[],
  { team, people, tasks, clock }: PlanRead,
): Promise<void> {
  const before = await taken.taken(calendar.key);
  if (before === null && !(await isPeopleKnown(tasks))) return;
  const found = takenIn(events, { team, people, kept: await timeOff.all(), before, at: clock.minute() });
  if (before === null || found.length > 0) await taken.take(calendar.key, found);
}
