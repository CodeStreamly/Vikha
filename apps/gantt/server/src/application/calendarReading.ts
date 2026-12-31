// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the team's calendar: what it holds and Vikha does not know yet is taken into the time off kept
 * (`domain/takingIn.ts`), and what still waits follows the events it came from (`domain/movedEvents.ts`).
 *
 * @remarks
 * A calendar that cannot be read costs nothing kept: the plan says so in a note, and the time off stays as it is. A
 * calendar is not taken in before the tasks were pulled once, since the people they name are not known until then and
 * their events, there from the start, would have to wait for a decision.
 */
import type { GanttPerson } from '@vikha/domain';
import { ConflictError } from '../domain/conflict.ts';
import { requestsMoved, type MovedRequest } from '../domain/movedEvents.ts';
import { takenIn, type Reading } from '../domain/takingIn.ts';
import type { Team } from '../domain/team.ts';
import { TIME_OFF_NOTE, type TimeOff } from '../domain/timeOff.ts';
import type {
  CalendarReadAt,
  CalendarTaken,
  Clock,
  ErrorReporter,
  Moment,
  TakenEventsStore,
  TaskSource,
  TimeOffCalendar,
  TimeOffStore,
} from './ports.ts';

/** What a calendar is read from and taken into: the calendar of the workspace, what came from it, the time off kept. */
interface CalendarTakes {
  readonly calendar: TimeOffCalendar;
  readonly taken: TakenEventsStore;
  readonly timeOff: Pick<TimeOffStore, 'all'>;
}

/**
 * What a workspace's calendar is exchanged with: the same, the time off that follows it, and where what fails apart from
 * any request is told.
 */
export interface CalendarSources extends CalendarTakes {
  readonly timeOff: Pick<TimeOffStore, 'all' | 'move'>;
  readonly moment: Moment;
  readonly reporter: ErrorReporter;
}

/** What a reading found: the events, null when nothing was read, and why not; and when it was. */
export interface CalendarRead extends CalendarReadAt {
  readonly events: readonly TimeOff[] | null;
  readonly notes: readonly string[];
}

/** Nothing read: there is no calendar. */
export const NOT_READ: CalendarRead = { events: null, notes: [], at: '', moment: 0 };

/** What the calendar holds, read then, or why it could not be read. */
export async function readCalendar(calendar: TimeOffCalendar, when: CalendarReadAt): Promise<CalendarRead> {
  try {
    return { events: await calendar.events(), notes: [], ...when };
  } catch (error: unknown) {
    const why = error instanceof Error ? error.message : String(error);
    return { events: null, notes: [`${TIME_OFF_NOTE}${why}`], ...when };
  }
}

/** How much time off the first reading of this calendar would begin; none when it was read before. */
export async function begunBy(
  { calendar, taken, timeOff }: CalendarTakes,
  { team, people, clock }: Pick<PlanRead, 'team' | 'people'> & { readonly clock: Clock },
): Promise<number> {
  if ((await taken.taken(calendar.key)) !== null) return 0;
  const [events, kept] = [await calendar.events(), await timeOff.all()];
  const found = takenIn(events, { team, people, kept, before: null, at: clock.minute() });
  return found.filter(({ off }) => typeof off !== 'string').length;
}

/** Whose events they may be: the team and the people of the plan, and how the tasks that name them are pulled. */
export interface PlanRead {
  readonly team: Team;
  readonly people: readonly GanttPerson[];
  readonly tasks: Pick<TaskSource, 'pulledAt' | 'pullState'>;
}

/** Whether the people the tasks name are known: the tasks were pulled once, or there is nothing to pull. */
async function isPeopleKnown(tasks: PlanRead['tasks']): Promise<boolean> {
  return (await tasks.pulledAt()) !== '' || (await tasks.pullState()) === null;
}

/** Keep what the request became, unless somebody changed it since it was read: the next reading sees what they made of it. */
async function keepMoved(timeOff: CalendarSources['timeOff'], { id, seen, became }: MovedRequest): Promise<void> {
  try {
    await timeOff.move({ id, seen }, () => became);
  } catch (error: unknown) {
    if (!(error instanceof ConflictError)) throw error;
  }
}

/** Make the waiting requests follow their events; nothing was taken in before, nothing follows. */
async function follow(
  timeOff: CalendarSources['timeOff'],
  { events, last }: { readonly events: readonly TimeOff[]; readonly last: CalendarTaken | null },
  reading: Reading,
): Promise<void> {
  if (last === null) return;
  for (const request of requestsMoved(events, last.events, reading)) await keepMoved(timeOff, request);
}

/** Whether the calendar read at this moment was read before the last reading taken in. */
function isBefore(moment: number, last: CalendarTaken | null): boolean {
  return moment < (last?.moment ?? 0);
}

/**
 * Take in what was read, for these people of the plan, and keep when it was: the requests that wait follow their events
 * first, so an event put on the days another left is not taken for that one; nothing read, nothing done.
 *
 * @remarks
 * A reading older than the last one taken in, which another server may have made, does nothing: what came into the
 * calendar since would look deleted in it, and what was deleted since would come back.
 */
export async function takeIn(
  { calendar, taken, timeOff }: Omit<CalendarSources, 'moment' | 'reporter'>,
  read: CalendarRead,
  { team, people, tasks }: PlanRead,
): Promise<void> {
  const { events, at, moment } = read;
  if (events === null) return;
  const last = await taken.taken(calendar.key);
  if (isBefore(moment, last)) return;
  if (last === null && !(await isPeopleKnown(tasks))) return;
  const reading = { team, people, kept: await timeOff.all(), before: last?.events ?? null, at };
  await follow(timeOff, { events, last }, reading);
  await taken.take(calendar.key, takenIn(events, { ...reading, kept: await timeOff.all() }), { at, moment });
}
