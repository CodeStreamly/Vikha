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
import type { GanttPerson, TeamCalendar } from '@vikha/domain';
import type { KeptCalendar } from '../domain/connectedCalendar.ts';
import { takenIn } from '../domain/takingIn.ts';
import type { Team } from '../domain/team.ts';
import { TIME_OFF_NOTE, type TimeOff } from '../domain/timeOff.ts';
import type { CalendarAccounts, Clock, TakenEventsStore, TaskSource, TimeOffCalendar, TimeOffStore } from './ports.ts';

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

/** How a calendar was last read: when it last answered, and why it does not now. */
export type CalendarState = Pick<TeamCalendar, 'syncedAt' | 'why'>;

/** How the calendar stands after this reading made at this minute, given how it stood before it. */
export function stateAfter({ events }: CalendarRead, before: CalendarState | null, at: string): CalendarState {
  return events === null ? { syncedAt: before?.syncedAt ?? null, why: 'down' } : { syncedAt: at, why: null };
}

/**
 * The calendar a workspace keeps connected, its days in this time zone, read through the service as it is at each
 * reading (null: the copy has no client to ask it with).
 */
export function connectedCalendar(
  { connected, key }: KeptCalendar,
  accounts: () => CalendarAccounts | null,
  zone: string,
): TimeOffCalendar {
  return {
    key: connected.id,
    events: async () => {
      const service = accounts();
      if (service?.client !== connected.client) {
        throw new Error('the copy no longer has the sign-in client it was connected with; connect it again');
      }
      return service.opened(key, connected.id, zone).events();
    },
  };
}

/** How much time off the first reading of this calendar would begin; none when it was read before. */
export async function begunBy(
  { calendar, taken, timeOff }: CalendarSources,
  { team, people, clock }: Pick<PlanRead, 'team' | 'people' | 'clock'>,
): Promise<number> {
  if ((await taken.taken(calendar.key)) !== null) return 0;
  const [events, kept] = [await calendar.events(), await timeOff.all()];
  const found = takenIn(events, { team, people, kept, before: null, at: clock.minute() });
  return found.filter(({ off }) => typeof off !== 'string').length;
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
