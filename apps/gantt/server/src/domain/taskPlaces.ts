// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a task kept in Vikha may stand: in a project kept there too, under a task of the level over its own in the same
 * project, or alone unless it is a sub-task.
 *
 * @remarks
 * A task under another is a level lower, so a chain of them never closes on itself. A refusal is of the field that was
 * asked to change: a sub-task sent to another project is refused there, not at the task it stands under.
 *
 * @security every key and id asked for - one the person asking does not see is refused as one there is none of
 */
import type { TaskDraft, TaskField, WorkLevel } from '@vikha/domain';
import { standingOf, taskCalled, type OwnTask, type TasksHeld } from './ownTasks.ts';
import type { Placed } from './seenItems.ts';
import { TaskRefusedError, TaskUnseenError } from './taskRefusals.ts';

/** What the person asking sees of the plan. */
export interface TaskSight {
  /** Whether the task with this key is among those they see, a tracker's too. */
  readonly isSeen: (key: string) => boolean;
  /** Whether it is among those they see and a tracker keeps it, not Vikha. */
  readonly isElsewhere: (key: string) => boolean;
  /** Whether they see the project. */
  readonly isReached: (project: string | null) => boolean;
  /** Whether a task that stands so is sent to them whole, not by its name and dates alone. */
  readonly isWhole: (task: Placed) => boolean;
  /** The ids of the people they see on the plan. */
  readonly people: ReadonlySet<string>;
}

/**
 * What the person sees with the tasks held now among it: a task kept in Vikha is seen as it stands now, whether it was
 * made or sent to another project since their plan was built; one not theirs to read whole, where it is on their plan
 * or is a milestone.
 */
export function sightNow({ tasks, work }: TasksHeld, sight: TaskSight): TaskSight {
  const isSeenNow = ({ key, draft }: OwnTask): boolean => {
    if (!sight.isReached(draft.project)) return false;
    return isTaskWhole(draft, sight) || sight.isSeen(key) || standingOf(work, draft).type.level === 'over';
  };
  const now = new Map(tasks.map((task) => [task.key, isSeenNow(task)]));
  return { ...sight, isSeen: (key) => now.get(key) ?? sight.isSeen(key) };
}

/** Whether the person is sent the task whole as its form stands: one kept in Vikha is no invoice's. */
export function isTaskWhole({ project, assignee }: TaskDraft, sight: TaskSight): boolean {
  return sight.isWhole({ project, assignee, invoice: false });
}

/** What a task is to stand in: the tasks held, what is seen of them, and the fields the change names. */
interface Placing {
  readonly held: TasksHeld;
  readonly sight: TaskSight;
  /** The fields asked to change; every one of a task to make. */
  readonly asked: ReadonlySet<TaskField>;
}

/** The level a task of each level may stand under; none for a task over the others. */
const UNDER: Readonly<Record<WorkLevel, WorkLevel | null>> = { over: null, task: 'over', sub: 'task' };

/** Refuses a project the person does not see, and one whose tasks are not kept in Vikha. */
function refuseProject({ held, sight }: Placing, project: string | null): void {
  if (!sight.isReached(project)) throw new TaskUnseenError(project ?? '');
  if (project === null || !held.projects.has(project)) throw new TaskRefusedError('project', 'project');
}

/** The task to stand under, one kept in Vikha that the person sees. */
function parentCalled({ held, sight }: Placing, key: string): OwnTask {
  const parent = held.tasks.find((task) => task.key === key);
  if (parent !== undefined && sight.isSeen(parent.key)) return parent;
  if (sight.isElsewhere(key)) throw new TaskRefusedError('parent', 'project');
  throw new TaskUnseenError(key);
}

/** Refuses the task to stand under when it is of another project, or of a level this one does not stand under. */
function refuseParent(placing: Placing, draft: TaskDraft, level: WorkLevel): void {
  if (draft.parent === null) return;
  const { held, asked } = placing;
  const isBlamed = (field: TaskField): boolean => asked.has(field) && !asked.has('parent');
  if (level === 'over') {
    if (isBlamed('kind')) throw new TaskRefusedError('kind', 'level');
    return;
  }
  const parent = parentCalled(placing, draft.parent);
  if (parent.draft.project !== draft.project) {
    throw isBlamed('project') ? new TaskRefusedError('project', 'parent') : new TaskRefusedError('parent', 'project');
  }
  if (standingOf(held.work, parent.draft).type.level !== UNDER[level]) {
    throw new TaskRefusedError(isBlamed('kind') ? 'kind' : 'parent', 'level');
  }
}

/**
 * Refuses a place the task may not have, of those the change asks for.
 *
 * @throws TaskRefusedError naming the field; TaskUnseenError for a project or a task the person does not see.
 */
export function refusePlace(placing: Placing, draft: TaskDraft, level: WorkLevel): void {
  const { asked } = placing;
  if (asked.has('project')) refuseProject(placing, draft.project);
  if (asked.has('parent') || asked.has('project') || asked.has('kind')) refuseParent(placing, draft, level);
}

/** Every task under the one with this key, down to the last. */
export function allUnder(tasks: readonly OwnTask[], key: string): OwnTask[] {
  const byParent = Map.groupBy(tasks, ({ draft }) => draft.parent);
  const under = (parent: string): OwnTask[] =>
    (byParent.get(parent) ?? []).flatMap((task) => [task, ...under(task.key)]);
  return under(key);
}

/** The key of the milestone over the task, however far up it is; null for a milestone and for a task under none. */
export function milestoneOver(held: Pick<TasksHeld, 'tasks' | 'work'>, { draft }: OwnTask): string | null {
  const over = held.tasks.find(({ key }) => key === draft.parent);
  if (over === undefined) return null;
  return standingOf(held.work, over.draft).type.level === 'over' ? over.key : milestoneOver(held, over);
}

/**
 * The task with this key, one kept in Vikha that the person sees.
 *
 * @throws TaskUnseenError when there is none, or they do not see it; TaskRefusedError for one a tracker keeps.
 */
export function ownCalled({ tasks }: TasksHeld, key: string, sight: TaskSight): OwnTask {
  const task = taskCalled(tasks, key);
  if (task !== undefined && sight.isSeen(task.key)) return task;
  if (sight.isElsewhere(key)) throw new TaskRefusedError('project', 'project');
  throw new TaskUnseenError(key);
}
