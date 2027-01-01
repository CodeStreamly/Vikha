// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What becomes of the tasks kept in Vikha when the workspace's statuses or types change: those of an entry removed go
 * where its remover said, all of them or each its own way, with a line of history that keeps the old name, and those of
 * a status that means something else now are closed or open as it says, with a line of what blocked them until then, and
 * one of the status where it means blocked now or work in another state (`taskLines.ts`).
 *
 * @remarks
 * A task given another type goes on in its status while tasks of that type go through it, else in the one nearest to it
 * in what it means. The order is the design system's own, held by a test.
 */
import {
  canonical,
  type TaskDraft,
  type TaskHistoryField,
  type WorkLists,
  type WorkMeaning,
  type WorkStatus,
} from '@vikha/domain';
import { isShown, refuseLacking, tasksAnswered, type AnsweredTask, type Answering } from './answeredTasks.ts';
import { ListChangedError } from './conflict.ts';
import type { RankedWork } from './keptWork.ts';
import { standingOf, type OwnTask, type TasksWritten } from './ownTasks.ts';
import { settled } from './settlingTasks.ts';
import { linesOf, type ChangeMade } from './taskLines.ts';
import { TasksLeftError } from './taskRefusals.ts';
import { nearestStatus } from './workCounts.ts';

/** The lists before a change and after it, and where the tasks of an entry it removed go. */
interface ListsChanged extends Answering {
  readonly before: RankedWork;
  readonly after: RankedWork;
}

/** What else is near each meaning, the nearest first. */
const NEAR: Readonly<Record<WorkMeaning, readonly WorkMeaning[]>> = {
  backlog: ['todo'],
  todo: ['backlog'],
  progress: ['review', 'waiting'],
  review: ['progress'],
  waiting: ['progress'],
  blocked: ['progress', 'waiting'],
  done: [],
  canceled: ['done'],
};

/** Whether the list has an entry of this id. */
function has(list: readonly { readonly id: string }[], id: string): boolean {
  return list.some((entry) => entry.id === id);
}

/** The tasks that stand in an entry the lists no longer have. */
function leftWithout(tasks: readonly OwnTask[], { statuses, types }: WorkLists): OwnTask[] {
  return tasks.filter(({ draft: { kind, state } }) => !has(types, kind) || !has(statuses, state));
}

/** The statuses the tasks of this type go through. */
function through({ statuses, types }: WorkLists, type: string): readonly WorkStatus[] {
  const own = types.find(({ id }) => id === type)?.statuses ?? null;
  return own === null ? statuses : statuses.filter(({ id }) => own.includes(id));
}

/**
 * The status a task given another type stands in: its own when tasks of that type go through it, else the one said for
 * it, else the nearest.
 */
function statusUnder({ before, after }: ListsChanged, { task: { draft }, to, state }: AnsweredTask): string {
  const among = through(after, to);
  if (has(among, draft.state)) return draft.state;
  const { means } = standingOf(before, draft).status;
  return state ?? nearestStatus(among, [means, ...NEAR[means]])?.id ?? draft.state;
}

/** Where the task stands once the entry it was in is gone, and it goes there. */
function standsAfter(lists: ListsChanged, one: AnsweredTask): Pick<TaskDraft, 'kind' | 'state'> {
  const { kind } = one.task.draft;
  return has(lists.after.types, kind) ? { kind, state: one.to } : { kind: one.to, state: statusUnder(lists, one) };
}

/** Whether the entry the task would get is there: a type of the level of its own, or a status. */
function isThere({ before, after }: ListsChanged, { task: { draft }, to }: AnsweredTask): boolean {
  const { level } = standingOf(before, draft).type;
  const types = after.types.filter((type) => type.level === level);
  return has(has(after.types, draft.kind) ? after.statuses : types, to);
}

/** Whether a status is said for the task where there is a place for it: its new type has not its own, and has that one. */
function isStateSo({ after }: ListsChanged, { task: { draft }, to, state }: AnsweredTask): boolean {
  if (state === undefined) return true;
  const among = through(after, to);
  return !has(among, draft.state) && has(among, state);
}

/**
 * The tasks of the entry that goes, each with what it gets.
 *
 * @throws ListChangedError when they are other tasks than were shown, or what one was told to get is another now;
 *   TasksLeftError with how many wait for an answer; AnswersLackingError with those whose type goes not through the
 *   status they would get.
 */
function answersFor(tasks: readonly OwnTask[], lists: ListsChanged): readonly AnsweredTask[] {
  const answered = tasksAnswered(leftWithout(tasks, lists.after), lists, (left) => new TasksLeftError(left));
  if (!isShown(lists)) return answered;
  const isSo = answered.every((one) => isThere(lists, one) && isStateSo(lists, one));
  if (!isSo) throw new ListChangedError('The statuses and types');
  refuseLacking(answered, ({ task: { draft }, to }) => {
    return !has(lists.after.types, draft.kind) || has(through(lists.after, draft.kind), to);
  });
  return answered;
}

/** The fields told of a task that stays in its status when that one comes to mean something else. */
const OF_MEANING: ReadonlySet<TaskHistoryField> = new Set(['status', 'blockedNote']);

/** Whether the task went to another type or status. */
function isMoved(was: OwnTask, now: OwnTask): boolean {
  return was.draft.kind !== now.draft.kind || was.draft.state !== now.draft.state;
}

/**
 * The tasks a change of the lists changes, and the lines their histories get.
 *
 * @throws what {@link answersFor} throws, for a removal its tasks cannot follow.
 */
export function movedTasks(
  tasks: readonly OwnTask[],
  lists: ListsChanged,
  made: ChangeMade,
): Omit<TasksWritten, 'about'> {
  const { before, after } = lists;
  const gone = new Map(answersFor(tasks, lists).map((one) => [one.task, one]));
  const moved = tasks.map((task) => {
    const one = gone.get(task);
    const draft = { ...task.draft, ...(one === undefined ? {} : standsAfter(lists, one)) };
    return [task, settled({ ...task, draft }, standingOf(after, draft), made)] as const;
  });
  const told = moved.map(([was, now]) => {
    const lines = linesOf({ task: was, work: before }, { task: now, work: after }, made);
    return { was, now, lines: isMoved(was, now) ? lines : lines.filter(({ change }) => OF_MEANING.has(change.field)) };
  });
  const changed = told.filter(({ was, now, lines }) => lines.length > 0 || canonical(was) !== canonical(now));
  return { tasks: changed.map(({ now }) => now), lines: changed.flatMap(({ lines }) => lines) };
}
