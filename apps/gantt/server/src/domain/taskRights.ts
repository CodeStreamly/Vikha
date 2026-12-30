// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * By which right a task kept in Vikha is made, changed and commented on: a milestone by the right to change the plan,
 * whose dates are its own, any other task by the right to that act on the tasks, which may reach one's own alone.
 *
 * @security every save of a task - judged by the level, the project and the person the task has and by those it would
 *   have, so a task that becomes a milestone, and a milestone that becomes a task, take both rights, and so does a
 *   milestone that goes to another project with tasks under it
 */
import type { GanttItem, RoleAct } from '@vikha/domain';
import type { Rights } from './rights.ts';

/** What tells by which right a task is saved: whether it is over the others, its project and whose it is. */
export interface TaskPlaced extends Pick<GanttItem, 'assignee'> {
  readonly isOver: boolean;
  /** Undefined: whichever project, where the one asked for is not there for them. */
  readonly project: string | null | undefined;
}

/** A task saved by one whose rights do not reach it: refused, saying which are missing. */
export class NotTheirsError extends Error {
  /** The error's name, as reports and the agent's answers show it. */
  override readonly name = 'NotTheirsError';
}

/** Whether somebody may do this with the task. */
export function mayWithTask(rights: Rights, act: RoleAct, { isOver, project, assignee }: TaskPlaced): boolean {
  if (isOver) return rights.may('plan', 'change', project);
  const isOwn = assignee !== null && assignee === rights.person;
  return rights.mayOthers('tasks', act, project) || (isOwn && rights.may('tasks', act, project));
}

/**
 * Refuses a save of this task by one who may not make it.
 *
 * @throws NotTheirsError.
 */
export function refuseNotTheirs(rights: Rights, act: RoleAct, task: TaskPlaced): void {
  if (mayWithTask(rights, act, task)) return;
  throw new NotTheirsError(`You may not change the ${task.isOver ? 'milestones' : 'tasks'} of this workspace`);
}
