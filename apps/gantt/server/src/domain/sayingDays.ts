// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The true days of the work of a task kept in Vikha, said by a person where Vikha's own count is not what happened: the
 * day it began and the day it closed, for work done before it was written here.
 *
 * @remarks
 * A day said is asked of the task as it stands once the rest of the same save is made, so a task may be closed and its
 * true day said at once. Null gives the day back to Vikha's count.
 */
import {
  isUnbegun,
  type IsoDate,
  type TaskChange,
  type TaskChanging,
  type WorkDays,
  type WorkMeaning,
} from '@vikha/domain';
import { dayOf } from './days.ts';
import { closedCounted, isOver, ownBeginning } from './daysOfWork.ts';
import type { OwnTask, TaskLine } from './ownTasks.ts';
import type { ChangeMade } from './taskLines.ts';
import { TaskRefusedError } from './taskRefusals.ts';
import { beganBy } from './tasks.ts';

/** The two days, in the order a history tells a change of both. */
export const WORK_DAYS = ['began', 'closed'] as const satisfies readonly (keyof WorkDays)[];

/** The two days as they are asked for: one left out is not asked for. */
type DaysAsked = Partial<WorkDays>;

/** A task at one moment of a save: with everything done to it by then, and what its status means then. */
export interface TaskThen {
  readonly task: OwnTask;
  readonly history: readonly TaskChange[];
  readonly means: WorkMeaning;
}

/** What is asked of a task: what its form is to say, and the days of its work. */
export function askedApart({ began, closed, ...form }: TaskChanging['task']): {
  readonly form: Omit<TaskChanging['task'], keyof WorkDays>;
  readonly days: DaysAsked;
} {
  return { form, days: { ...(began === undefined ? {} : { began }), ...(closed === undefined ? {} : { closed }) } };
}

/** The two days of the task once these are asked of it: one said as it is said, null as Vikha counts it. */
export function daysWith({ task, history, means }: TaskThen, asked: DaysAsked = {}): WorkDays {
  const { began: beganSaid = task.beganSaid, closed: closedSaid = task.closed } = asked;
  const closed = closedSaid ?? (isOver(means) ? closedCounted({ history, closed: task.closed }) : null);
  return { began: beganBy(ownBeginning({ ...task, history, beganSaid, closed }, means), null, closed), closed };
}

/** Refuses a day said of what has not happened to the task: a closing while it is open, a beginning before any. */
function refuseNotSo(then: TaskThen, { began = null, closed = null }: DaysAsked): void {
  if (closed !== null && !isOver(then.means)) throw new TaskRefusedError('closed', 'open');
  if (began !== null && isUnbegun(then.means) && daysWith(then).began === null)
    throw new TaskRefusedError('began', 'notBegun');
}

/**
 * Refuses a day after today, and days that would close the work before it began: at the beginning when it is asked for.
 *
 * @invariant The days a task is kept with never close its work before it began, so only a day asked for now can.
 */
function refuseOrder({ began, closed }: WorkDays, asked: DaysAsked, today: IsoDate): void {
  const ahead = WORK_DAYS.find((field) => (asked[field] ?? today) > today);
  if (ahead !== undefined) throw new TaskRefusedError(ahead, 'future');
  if (began === null || closed === null || began <= closed) return;
  if (asked.began === undefined) throw new TaskRefusedError('closed', 'beforeBegan');
  throw new TaskRefusedError('began', 'afterClosed');
}

/**
 * The task with the days asked for, and the lines its history gets of them.
 *
 * @throws TaskRefusedError naming the day at fault.
 */
export function withDays(
  [before, after]: readonly [TaskThen, TaskThen],
  asked: DaysAsked,
  made: ChangeMade,
): { readonly task: OwnTask; readonly lines: readonly TaskLine[] } {
  const [was, now] = [daysWith(before), daysWith(after, asked)];
  refuseNotSo(after, asked);
  refuseOrder(now, asked, dayOf(made.at));
  const changed = WORK_DAYS.filter((field) => asked[field] !== undefined && was[field] !== now[field]);
  const { began: beganSaid = after.task.beganSaid } = asked;
  return {
    task: { ...after.task, beganSaid, closed: now.closed },
    lines: changed.map((field) => ({
      key: after.task.key,
      change: { field, from: was[field], to: now[field], ...made },
    })),
  };
}
