// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What becomes of the tasks kept in Vikha when the workspace's priorities, or a project's choice of them, change: those
 * given another keep a line of what both were called that day; those nobody chose one for keep the one they were shown
 * with where a new task gets another from now on.
 */
import type { Getting } from './changingPriorities.ts';
import { prioritiesIn, type KeptWork } from './keptWork.ts';
import type { OwnTask, TasksWritten } from './ownTasks.ts';
import { linesOf, type ChangeMade } from './taskLines.ts';

/** The lists before a change and after it, and what each task gets with it. */
interface RanksChanged {
  readonly before: KeptWork;
  readonly after: KeptWork;
  readonly gets: Getting;
}

/** The tasks the change gives another priority, and the lines their histories get. */
export function rankedAnew(
  tasks: readonly OwnTask[],
  { before, after, gets }: RanksChanged,
  made: ChangeMade,
): Omit<TasksWritten, 'about'> {
  const moved = tasks.flatMap((task) => {
    const priority = gets(task) ?? task.draft.priority;
    const isSame = priority === task.draft.priority;
    return isSame ? [] : [[task, { ...task, draft: { ...task.draft, priority } }] as const];
  });
  return {
    tasks: moved.map(([, now]) => now),
    lines: moved.flatMap(([was, now]) => linesOf({ task: was, work: before }, { task: now, work: after }, made)),
  };
}

/**
 * Each project of these tasks where a new task gets another priority after the change, with the one it got before; none
 * where that one is gone, since every task that had it was given another.
 */
export function firstsBefore(
  tasks: readonly OwnTask[],
  before: KeptWork,
  after: KeptWork,
): (readonly [project: string, priority: string])[] {
  const projects = new Set(tasks.flatMap(({ draft }) => draft.project ?? []));
  return [...projects]
    .map((project) => [project, prioritiesIn(before, project).priority] as const)
    .filter(([project, former]) => {
      const isThere = after.priorities.some(({ id }) => id === former);
      return isThere && prioritiesIn(after, project).priority !== former;
    });
}
