// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priority a task kept in Vikha has: the one its project gives a new task where nobody chose one, and the nearest its
 * project works with where it goes to another that does not work with its own.
 */
import { fitPriority, type TaskDraft, type WorkLevel } from '@vikha/domain';
import { choiceOf, prioritiesIn, type KeptWork } from './keptWork.ts';
import { TaskRefusedError } from './taskRefusals.ts';

/** The level a task stands on, and its form before a change; none of a task to make. */
interface Ranking {
  readonly level: WorkLevel;
  readonly was?: TaskDraft;
}

/** The form with the priority it is kept with; as it is on a level that has none, and where one is asked for. */
export function ranked(work: KeptWork, draft: TaskDraft, { level, was }: Ranking): TaskDraft {
  const { priority, project } = draft;
  const isGoing = was !== undefined && was.project !== project && was.priority === priority;
  if (level !== 'task' || (priority !== null && !isGoing)) return draft;
  return { ...draft, priority: fitPriority(work, choiceOf(work, project), priority) };
}

/**
 * Refuses a priority asked for that the workspace has no more, or that the task's project does not work with.
 *
 * @throws TaskRefusedError.
 */
export function refusePriority(work: KeptWork, { priority, project }: TaskDraft): void {
  if (priority === null || prioritiesIn(work, project).priorities.some(({ id }) => id === priority)) return;
  const isKnown = work.priorities.some(({ id }) => id === priority);
  throw new TaskRefusedError('priority', isKnown ? 'project' : 'gone');
}
