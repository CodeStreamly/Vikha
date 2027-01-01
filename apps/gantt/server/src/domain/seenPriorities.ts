// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priorities of a workspace's tasks in the plan somebody is sent: everybody of the workspace gets the list and what
 * the projects they see chose of it, whatever they may change.
 */
import type { GanttPlan } from '@vikha/domain';
import type { Rights } from './rights.ts';
import { without } from './recording.ts';

/**
 * The plan with the priorities as somebody is sent them.
 *
 * @security the workspace's priorities - a client is sent neither the list nor any project's choice, with the words on
 *   when to choose each: only the name of the one a task they see has, on the task itself
 */
export function withPrioritiesSeen(plan: GanttPlan, { isClient }: Pick<Rights, 'isClient'>): GanttPlan {
  if (!isClient) return plan;
  const projects = plan.projects.map((project) => without(project, ['priorities']));
  const { work } = plan;
  return { ...plan, projects, ...(work === undefined ? {} : { work: without(work, ['priorities', 'priority']) }) };
}
