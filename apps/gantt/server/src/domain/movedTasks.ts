// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What becomes of the tasks kept in Vikha when the workspace's statuses or types change: those of an entry removed go
 * where its remover said, each with a line of its history that keeps the old name, and those of a status that means
 * something else now are closed or open as it says, with a line of what blocked them until then or of being blocked now.
 *
 * @remarks
 * A task given another type goes on in its status while tasks of that type go through it, else in the one nearest to it
 * in what it means. The order is the design system's own, held by a test.
 */
import type { TaskDraft, TaskHistoryField, WorkLists, WorkMeaning } from '@vikha/domain';
import { canonical } from '@vikha/domain';
import { standingOf, type OwnTask, type TasksWritten } from './ownTasks.ts';
import { settled } from './settlingTasks.ts';
import { linesOf, type ChangeMade } from './taskLines.ts';
import { nearestStatus } from './workCounts.ts';

/** The lists before a change and after it, and where the tasks of an entry it removed go: null when nobody said. */
interface ListsChanged {
  readonly before: WorkLists;
  readonly after: WorkLists;
  readonly to: string | null;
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
export function leftWithout(tasks: readonly OwnTask[], { statuses, types }: WorkLists): OwnTask[] {
  return tasks.filter(({ draft: { kind, state } }) => !has(types, kind) || !has(statuses, state));
}

/** The entry's own id while the list has it, else the one its tasks go to. */
function keptOr(list: readonly { readonly id: string }[], id: string, to: string | null): string {
  return has(list, id) ? id : (to ?? id);
}

/** The status a task given another type stands in: its own when tasks of that type go through it, else the nearest. */
function statusUnder({ before, after }: ListsChanged, type: string, was: TaskDraft): string {
  const own = after.types.find(({ id }) => id === type)?.statuses ?? null;
  if (own === null || own.includes(was.state)) return was.state;
  const { means } = standingOf(before, was).status;
  const among = after.statuses.filter(({ id }) => own.includes(id));
  return nearestStatus(among, [means, ...NEAR[means]])?.id ?? was.state;
}

/** Where the task stands once the entry it was in is gone. */
function standsAfter(draft: TaskDraft, lists: ListsChanged): Pick<TaskDraft, 'kind' | 'state'> {
  const { after, to } = lists;
  const kind = keptOr(after.types, draft.kind, to);
  if (kind !== draft.kind) return { kind, state: statusUnder(lists, kind, draft) };
  return { kind, state: keptOr(after.statuses, draft.state, to) };
}

/** The fields told of a task that stays in its status when that one comes to mean something else. */
const OF_MEANING: ReadonlySet<TaskHistoryField> = new Set(['status', 'blockedNote']);

/** Whether the task went to another type or status. */
function isMoved(was: OwnTask, now: OwnTask): boolean {
  return was.draft.kind !== now.draft.kind || was.draft.state !== now.draft.state;
}

/** The tasks a change of the lists changes, and the lines their histories get. */
export function movedTasks(
  tasks: readonly OwnTask[],
  lists: ListsChanged,
  made: ChangeMade,
): Omit<TasksWritten, 'about'> {
  const { before, after } = lists;
  const moved = tasks.map((task) => {
    const draft = { ...task.draft, ...standsAfter(task.draft, lists) };
    return [task, settled({ ...task, draft }, standingOf(after, draft), made)] as const;
  });
  const told = moved.map(([was, now]) => {
    const lines = linesOf({ task: was, work: before }, { task: now, work: after }, made);
    return { was, now, lines: isMoved(was, now) ? lines : lines.filter(({ change }) => OF_MEANING.has(change.field)) };
  });
  const changed = told.filter(({ was, now, lines }) => lines.length > 0 || canonical(was) !== canonical(now));
  return { tasks: changed.map(({ now }) => now), lines: changed.flatMap(({ lines }) => lines) };
}
