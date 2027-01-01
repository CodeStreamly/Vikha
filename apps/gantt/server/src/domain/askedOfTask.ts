// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change asks of a task kept in Vikha, read over the task as it is held: refused when a field sent changed since
 * it was read, else the form as asked with what the person does not see of it left as it was.
 */
import { canonical, TASK_FIELDS, taskKept, type TaskChanging, type TaskDraft, type WorkDays } from '@vikha/domain';
import { draftShown, standingOf, type OwnTask, type TasksHeld } from './ownTasks.ts';
import { askedApart, daysWith, WORK_DAYS, type DaysAsked, type TaskThen } from './sayingDays.ts';
import { labelled } from './taskMarks.ts';
import type { TaskSight } from './taskPlaces.ts';
import { ranked } from './taskPriorities.ts';
import { TaskMovedOnError, TaskUnseenError } from './taskRefusals.ts';

/** Refuses keys asked to be blocked when the person does not see one of them. */
export function refuseUnseen(asked: readonly string[], sight: TaskSight): void {
  const unseen = asked.find((key) => !sight.isSeen(key));
  if (unseen !== undefined) throw new TaskUnseenError(unseen);
}

/** The keys asked to be blocked, with those there already that the person does not see. */
function blocksAsked(asked: readonly string[], had: readonly string[], sight: TaskSight): string[] {
  refuseUnseen(asked, sight);
  return [...asked, ...had.filter((key) => !sight.isSeen(key))];
}

/** Every field a change may be asked of. */
const FIELDS = [...TASK_FIELDS, ...WORK_DAYS] as const;

/** A task as the one asking sees it, and as it would be with what they ask. */
interface Asking {
  readonly shown: TaskDraft & WorkDays;
  readonly kept: TaskDraft & WorkDays;
}

/** What is asked of each field, and what the one asking read there; a field that is undefined is not asked for. */
interface AskedOf extends Pick<TaskChanging, 'was'> {
  readonly task: Partial<Record<(typeof FIELDS)[number], unknown>>;
}

/** Whether something is asked of a field the task has no more, being now of another type or status. */
function isDropped(asked: unknown, kept: unknown): boolean {
  return kept === null && !['null', '""', '[]'].includes(canonical(asked));
}

/** Refuses a change of a field that is neither as it was read nor already as it is asked to be. */
function refuseMovedOn(key: string, { shown, kept }: Asking, { was, task }: AskedOf): void {
  const isOther = FIELDS.some((field) => {
    const now = canonical(shown[field]);
    const isSo = canonical(kept[field]) === now && !isDropped(task[field], kept[field]);
    return field in was && canonical(was[field]) !== now && !isSo;
  });
  if (isOther) throw new TaskMovedOnError(key);
}

/** The task's form once the change is made to it, as asked. */
function draftAsked(
  { draft }: OwnTask,
  { shown, asked }: { readonly shown: TaskDraft; readonly asked: Partial<TaskDraft> },
  sight: TaskSight,
): TaskDraft {
  const { blocks, remaining } = draft;
  return {
    ...draft,
    ...asked,
    blocks: asked.blocks === undefined ? blocks : blocksAsked(asked.blocks, blocks, sight),
    remaining: asked.remaining === undefined || asked.remaining === shown.remaining ? remaining : asked.remaining,
  };
}

/** What is asked of a task held: its form as asked, the days of its work, and the task before any of it. */
export interface AskedOver {
  readonly before: TaskThen;
  readonly said: Partial<TaskDraft>;
  readonly draft: TaskDraft;
  readonly days: DaysAsked;
}

/** What is asked of the task as it is held; refuses it when a field sent changed since it was read. */
export function askedOver(
  held: TasksHeld,
  { was, task: typed, on: task }: Pick<TaskChanging, 'was' | 'task'> & { readonly on: OwnTask },
  sight: TaskSight,
): AskedOver {
  const { form, days } = askedApart(typed);
  const said = labelled(form, { tasks: held.tasks, sight, task });
  const { type, status } = standingOf(held.work, task.draft);
  const shown = draftShown(task, status);
  const seen = { ...shown, blocks: shown.blocks.filter(sight.isSeen) };
  const again = ranked(held.work, { ...seen, ...said }, { level: type.level, was: seen });
  const kept = taskKept(again, type.level, status.means);
  const before = { task, history: held.historyOf(task.key), means: status.means };
  const asking = { shown: { ...seen, ...daysWith(before) }, kept: { ...kept, ...daysWith(before, days) } };
  refuseMovedOn(task.key, asking, { was, task: { ...said, ...days } });
  return { before, said, draft: draftAsked(task, { shown, asked: said }, sight), days };
}
