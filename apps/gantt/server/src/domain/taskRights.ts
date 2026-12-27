// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * By which right a task kept in Vikha is made, changed and commented on: a milestone by the right to change the plan,
 * whose dates are its own, any other task by the right to change the tasks.
 *
 * @security every save of a task - judged by the level the task has and by the one it would have, so a task that becomes
 *   a milestone, and a milestone that becomes a task, take both rights, and so does a milestone that goes to another
 *   project with tasks under it
 */
import type { Access, AccessArea, WorkLevel } from '@vikha/domain';

/** What a task of each level is changed by the right to, and how a refusal calls it. */
const BY: Readonly<Record<WorkLevel, { readonly area: AccessArea; readonly called: string }>> = {
  over: { area: 'chart', called: 'milestones' },
  task: { area: 'tasks', called: 'tasks' },
  sub: { area: 'tasks', called: 'tasks' },
};

/** A task saved by one whose rights do not reach it: refused, saying which are missing. */
export class NotTheirsError extends Error {
  /** The error's name, as reports and the agent's answers show it. */
  override readonly name = 'NotTheirsError';
}

/**
 * Refuses a save of a task of this level by one who may not make it.
 *
 * @throws NotTheirsError.
 */
export function refuseNotTheirs({ areas }: Access, level: WorkLevel): void {
  const { area, called } = BY[level];
  if (areas[area] !== 'edit') throw new NotTheirsError(`You may not change the ${called} of this workspace`);
}
