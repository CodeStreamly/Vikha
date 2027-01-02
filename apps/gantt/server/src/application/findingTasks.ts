// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Finding tasks by words and by what they are, in the plan as last built, among those the one asking may see.
 *
 * @remarks
 * The plan is narrowed to the rights its reader holds once it has come and searched after, so what is found, its count
 * and the reasons go no further than those rights.
 *
 * @security one who searches - they are told of the tasks they see on the very plan that is searched
 */
import type { TaskAsk } from '../domain/taskAsk.ts';
import { tasksFound, type FoundPage, type TasksFound } from '../domain/tasksFound.ts';
import type { ReadingAsker } from './author.ts';
import { planSeenBy, type PlanOfCopy } from './planAsked.ts';

/**
 * The page asked for of the tasks the ask finds.
 *
 * @throws NoLongerInError when the reader is let in no more once the plan has come.
 */
export async function findTasks(
  from: PlanOfCopy,
  { skip, limit, ...ask }: TaskAsk & FoundPage,
  reader: ReadingAsker,
): Promise<TasksFound> {
  const { seen } = await planSeenBy(from, reader);
  return tasksFound(seen, ask, { skip, limit });
}
