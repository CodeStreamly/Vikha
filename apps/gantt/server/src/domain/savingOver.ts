// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who saves a task, over one plan: the person of it they are, and the projects, tasks and people of it they see.
 *
 * @security every save of a task - it reaches what its person sees of the very plan it is made over
 */
import type { GanttPlan } from '@vikha/domain';
import { NOT_ON_PLAN, RefusedError } from './recording.ts';
import type { TaskSaver } from './savingTasks.ts';
import { planSeen, type Viewer } from './seen.ts';
import { isItemWhole, type Placed } from './seenItems.ts';

/** Who saves, and the plan as they see it. */
export interface Saving {
  readonly saver: TaskSaver;
  readonly seen: GanttPlan;
}

/** Whoever looks at a plan, with their rights over this very one. */
export function viewingOver(plan: GanttPlan, viewer: Viewer): Viewer {
  return { ...viewer, rights: viewer.rights.over(plan) };
}

/**
 * Whoever this person of the plan is (null: one it does not name) saving over it at this minute, and what they see.
 *
 * @throws RefusedError when the plan names them nowhere.
 */
export function savingOver(
  plan: GanttPlan,
  asker: { readonly viewer: Viewer; readonly by: string | null },
  at: string,
): Saving {
  const by = plan.people.find(({ id }) => id === asker.by);
  if (by === undefined) throw new RefusedError(NOT_ON_PLAN);
  const viewer = viewingOver(plan, asker.viewer);
  const { rights } = viewer;
  const seen = planSeen(plan, viewer);
  const kinds = new Map(seen.items.map(({ key, kind }) => [key, kind]));
  const reached = new Set(seen.projects.map(({ id }) => id));
  const sight = {
    isSeen: (key: string) => kinds.has(key),
    isElsewhere: (key: string) => kinds.has(key) && kinds.get(key) === undefined,
    isReached: (project: string | null) => project !== null && reached.has(project),
    isWhole: (task: Placed) => isItemWhole(rights, task),
    people: new Set(seen.people.map(({ id }) => id)),
  };
  return { saver: { by: by.id, at, sight, rights, plan }, seen };
}
