// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the history of a task kept in Vikha says of a change: a line for each field that differs, in the words of the
 * day it was made.
 *
 * @remarks
 * A status, a type and a priority are said by what the workspace calls them, else by the chart's word or the id every
 * workspace knows it by, so a line still reads after a rename or a removal. A line of a status also keeps what it meant,
 * and there is one when the status a task stands in came to mean blocked, or another of the three states of work: not
 * begun, going on or over. So the days counted by what each status meant (`daysOfWork.ts`) stay as they were. The hours
 * left have a line only when somebody said them, from what was shown before: worked out from the estimate, they are
 * nobody's change.
 */
import { drawnMeaning, isUnbegun, priorityWord, taskChanged, type TaskField } from '@vikha/domain';
import { isOver } from './daysOfWork.ts';
import type { RankedWork } from './keptWork.ts';
import { draftShown, standingOf, type OwnTask, type Standing, type TaskLine } from './ownTasks.ts';

/** A task and the lists it stands in. */
interface Placed {
  readonly task: OwnTask;
  readonly work: RankedWork;
}

/** Who makes a change, when and why. */
export interface ChangeMade {
  /** The id of a person of the plan; null when it names none for whoever did it. */
  readonly by: string | null;
  readonly at: string;
  readonly comment: string | null;
  /** The agent that makes it for that person; absent when the person does. */
  readonly agent?: string;
}

/** A task's form as shown, its priority as it is called, and its type and status. */
interface Told extends Standing {
  readonly draft: OwnTask['draft'];
  readonly priority: string | null;
}

/** The task as its history tells it. */
function toldOf({ task, work }: Placed): Told {
  const standing = standingOf(work, task.draft);
  const priority = task.draft.priority === null ? null : priorityWord(work, task.draft.priority);
  return { ...standing, priority, draft: task.estimateAt === null ? task.draft : draftShown(task, standing.status) };
}

/** Whether its status came to mean blocked, or work in another state: not begun, going on or over. */
function isMeantAnew([was, now]: readonly [Told, Told]): boolean {
  const [from, to] = [was.status.means, now.status.means];
  const isOtherState = isUnbegun(from) !== isUnbegun(to) || isOver(from) !== isOver(to);
  return isOtherState || (from !== 'blocked' && to === 'blocked');
}

/** What the workspace calls the status, else the chart's word for it. */
function statusSaid({ status }: Told): string {
  return status.name ?? drawnMeaning(status.means).status;
}

/** What the workspace calls the type, else the id every workspace knows it by. */
function typeSaid({ type }: Told): string {
  return type.name ?? type.id;
}

/** The line of the type or of the status: what each was called that day, and what the statuses meant. */
function standingLine(
  field: 'kind' | 'state',
  [was, now]: readonly [Told, Told],
  made: ChangeMade,
): TaskLine['change'] {
  if (field === 'kind') return { field: 'type', from: typeSaid(was), to: typeSaid(now), ...made };
  const means = { fromMeans: was.status.means, toMeans: now.status.means };
  return { field: 'status', from: statusSaid(was), to: statusSaid(now), ...means, ...made };
}

/** The line of this field: its name in the history, what it was and became, and who changed it. */
function lineOf(field: TaskField, told: readonly [Told, Told], made: ChangeMade): TaskLine['change'] {
  if (field === 'kind' || field === 'state') return standingLine(field, told, made);
  const [was, now] = told;
  if (field === 'priority') return { field, from: was.priority, to: now.priority, ...made };
  if (field === 'start' || field === 'due') return { field, from: was.draft[field], to: now.draft[field], ...made };
  const values = { from: was.draft[field], to: now.draft[field], ...made };
  if (field === 'parent') return { field: now.type.level === 'sub' ? 'parent' : 'epic', ...values };
  return { field, ...values };
}

/** The lines the task's history gets: one for each field that differs between before and now. */
export function linesOf(before: Placed, after: Placed, made: ChangeMade): TaskLine[] {
  const told = [toldOf(before), toldOf(after)] as const;
  const fields = new Set(taskChanged(told[0].draft, told[1].draft));
  if (before.task.draft.remaining === after.task.draft.remaining) fields.delete('remaining');
  if (isMeantAnew(told)) fields.add('state');
  return [...fields].map((field) => ({ key: after.task.key, change: lineOf(field, told, made) }));
}
