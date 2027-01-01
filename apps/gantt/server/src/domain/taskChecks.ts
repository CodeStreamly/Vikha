// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What of a task's form, as asked for, the tasks and the lists held at that moment do not allow. */
import { TASK_FIELDS, taskProblems, type TaskDraft, type TaskField } from '@vikha/domain';
import type { Standing, TasksHeld } from './ownTasks.ts';
import { refusePlace, type TaskSight } from './taskPlaces.ts';
import { refusePriority } from './taskPriorities.ts';
import { TaskRefusedError } from './taskRefusals.ts';

/** A task to check: its form as asked, the lists' entries it is of, and the fields that change. */
export interface Checking {
  readonly draft: TaskDraft;
  readonly standing: Standing;
  readonly asked: ReadonlySet<TaskField>;
  /** The key it has or is to have. */
  readonly key: string;
}

/** Refuses what the form finds wrong by itself, the first field of it. */
function refuseProblems({ draft, standing, key }: Checking): void {
  const problems = taskProblems(draft, standing.type.level, key);
  for (const field of TASK_FIELDS) {
    const wrong = problems[field];
    if (wrong !== undefined) throw new TaskRefusedError(field, wrong);
  }
}

/** Refuses a status tasks of the type do not go through, when either is asked for. */
function refuseStanding({ draft, standing: { type }, asked }: Checking): void {
  if (!asked.has('state') && !asked.has('kind')) return;
  if (type.statuses?.includes(draft.state) === false) throw new TaskRefusedError('state', 'status');
}

/** Refuses a person who is not on the plan, when they are asked for. */
function refusePeople({ draft, asked }: Checking, { people }: TaskSight): void {
  for (const field of ['assignee', 'owner'] as const) {
    const person = draft[field];
    if (asked.has(field) && person !== null && !people.has(person)) throw new TaskRefusedError(field, 'gone');
  }
}

/**
 * Refuses anything wrong with the task as asked.
 *
 * @throws TaskRefusedError naming the field at fault; TaskUnseenError for a project or a task the person does not see.
 */
export function refuseWrong(held: TasksHeld, checking: Checking, sight: TaskSight): void {
  const { asked, draft, standing } = checking;
  refuseProblems(checking);
  refuseStanding(checking);
  refusePeople(checking, sight);
  refusePlace({ held, sight, asked }, draft, standing.type.level);
  if (asked.has('priority')) refusePriority(held.work, draft);
}
