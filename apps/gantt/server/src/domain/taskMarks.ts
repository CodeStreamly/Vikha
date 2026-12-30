// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a task kept in Vikha is found by, its priority and its labels, as somebody asks for them (#492).
 *
 * @remarks
 * The labels are one set for the whole workspace: a word that differs from a label in use only in its capitals or its
 * spaces is that label, and is written as it is.
 *
 * @security every label saved - one that stands only on tasks the person is not sent whole is written as they typed it, so
 *   the answer never tells that it is in use there
 */
import { labelsInUse, labelsKept, type TaskDraft, type WorkLevel } from '@vikha/domain';
import type { OwnTask } from './ownTasks.ts';
import { isTaskWhole, type TaskSight } from './taskPlaces.ts';
import { TaskRefusedError } from './taskRefusals.ts';

/** What the labels asked of a task are read beside. */
interface Labelling {
  /** Every task held. */
  readonly tasks: readonly OwnTask[];
  readonly sight: TaskSight;
  /** The task as it is; none for one to make. */
  readonly task?: OwnTask;
}

/** What is asked of a task, its labels in the spelling in use on the other tasks the person is sent whole. */
export function labelled<Asked extends Partial<TaskDraft>>(asked: Asked, { tasks, sight, task }: Labelling): Asked {
  if (asked.labels === undefined) return asked;
  const others = tasks.filter(({ key, draft }) => key !== task?.key && isTaskWhole(draft, sight));
  const inUse = labelsInUse(others.map(({ draft }) => draft.labels));
  return { ...asked, labels: labelsKept(asked.labels, { had: task?.draft.labels ?? null, inUse }) };
}

/**
 * Refuses a priority or labels asked for on a level that has none.
 *
 * @throws TaskRefusedError naming the first of the two.
 */
export function refuseMarks({ priority = null, labels = null }: Partial<TaskDraft>, level: WorkLevel): void {
  if (level === 'task') return;
  if (priority !== null) throw new TaskRefusedError('priority', 'level');
  if (labels !== null) throw new TaskRefusedError('labels', 'level');
}
