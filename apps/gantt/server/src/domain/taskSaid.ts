// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha said in words, as an agent says it: its project, its type and its status by what each is called,
 * and any task it names by a key that one has or had.
 *
 * @remarks
 * The type and the status are looked up in the lists held as the save is made, the project and the tasks on the plan as
 * the person asking sees it. A key no task there has is left as it was said, for the rules of the save to refuse.
 *
 * @security every project and task named - one the person asking does not see is told as one there is none of, and no
 *   type or status is chosen by it
 */
import type { GanttItem, GanttPlan, TaskAdding, TaskDraft, WorkLevel, WorkLists, WorkStatus } from '@vikha/domain';
import { standingOf, type TasksHeld } from './ownTasks.ts';
import { projectNamed } from './projects.ts';
import { RefusedError } from './recording.ts';
import { TaskRefusedError } from './taskRefusals.ts';
import { nearestStatus } from './workCounts.ts';
import { meant } from './workSaid.ts';

/** A task to make said in words: what it is called and where; a type or a status left out is chosen for it. */
type TaskNamed = Pick<TaskDraft, 'title' | 'project'> & Partial<TaskDraft>;

/** A task made said in words, and why. */
export interface TaskAddingSaid extends Omit<TaskAdding, 'task'> {
  readonly task: TaskNamed;
}

/** What of the plan a task's words are looked up in. */
type Seen = Pick<GanttPlan, 'projects' | 'items'>;

/** The type a new task is of when none is said, by its starting id; another of its level where that one is gone. */
const USUAL: Readonly<Record<Exclude<WorkLevel, 'over'>, string>> = { task: 'task', sub: 'subtask' };

/** The task called by this key now, else the one it was a former key of; the case of its letters ignored. */
export function itemCalled(items: readonly GanttItem[], said: string): GanttItem | undefined {
  const isSaid = (key: string): boolean => key.toLowerCase() === said.toLowerCase();
  return items.find(({ key }) => isSaid(key)) ?? items.find(({ formerKeys }) => formerKeys?.some(isSaid));
}

/** The key the task is called by now; as it was said when no task is called so. */
export function keyMeant({ items }: Seen, said: string): string {
  return itemCalled(items, said)?.key ?? said;
}

/**
 * The id of the project said.
 *
 * @throws RefusedError with those that keep their tasks in Vikha when none, or more than one, is called so.
 */
function projectMeant({ projects }: Seen, said: string): string {
  const id = projectNamed(projects, said);
  if (id !== null) return id;
  const own = projects.filter((project) => project.own).map((project) => `«${project.name}» (${project.id})`);
  const there = own.length === 0 ? 'none' : own.join(', ');
  throw new RefusedError(
    `No project, or more than one, is called «${said}». Those that keep their tasks in Vikha: ${there}`,
  );
}

/** The place said: its project by the id, the task over it and those it blocks by the keys they have now. */
function placeMeant(seen: Seen, { project, parent, blocks }: Partial<TaskDraft>): Partial<TaskDraft> {
  return {
    ...(typeof project === 'string' ? { project: projectMeant(seen, project) } : {}),
    ...(typeof parent === 'string' ? { parent: keyMeant(seen, parent) } : {}),
    ...(blocks === undefined ? {} : { blocks: blocks.map((key) => keyMeant(seen, key)) }),
  };
}

/**
 * The fields said, each name among them as the id or the key of what it names.
 *
 * @throws RefusedError with what there is when a project, a type or a status is called so by none, or by more than one.
 */
export function fieldsMeant({ types, statuses }: WorkLists, seen: Seen, said: Partial<TaskDraft>): Partial<TaskDraft> {
  const { kind, state } = said;
  return {
    ...said,
    ...placeMeant(seen, said),
    ...(kind === undefined ? {} : { kind: meant(types, kind, 'type').id }),
    ...(state === undefined ? {} : { state: meant(statuses, state, 'status').id }),
  };
}

/** The type of a new task when none is said: a sub-task's under a task of a project that is seen, else a task's. */
function kindUsual({ tasks, work }: TasksHeld, { projects }: Seen, parent: string | null | undefined): string {
  const seen = new Set<string | null>(projects.map(({ id }) => id));
  const over = tasks.find(({ key, draft: { project } }) => key === parent && seen.has(project));
  const level = over === undefined || standingOf(work, over.draft).type.level === 'over' ? 'task' : 'sub';
  const type = work.types.find(({ id }) => id === USUAL[level]) ?? work.types.find((one) => one.level === level);
  if (type === undefined) throw new TaskRefusedError('kind', 'gone');
  return type.id;
}

/** The status a new task of this type has when none is said: the first to be started, else one not planned yet. */
function stateUsual({ types, statuses }: WorkLists, kind: string): string {
  const through = types.find(({ id }) => id === kind)?.statuses;
  const isThrough = ({ id }: WorkStatus): boolean => through?.includes(id) ?? true;
  const status = nearestStatus(statuses.filter(isThrough), ['todo', 'backlog']);
  if (status === undefined) throw new TaskRefusedError('state', 'gone');
  return status.id;
}

/**
 * The task to make that is said, over the tasks held.
 *
 * @throws as {@link fieldsMeant}; TaskRefusedError when there is no type or no status to choose.
 */
export function newTaskMeant(held: TasksHeld, seen: Seen, said: TaskNamed): TaskAdding['task'] {
  const fields = fieldsMeant(held.work, seen, said);
  const { kind = kindUsual(held, seen, fields.parent) } = fields;
  return { ...said, ...fields, kind, state: fields.state ?? stateUsual(held.work, kind) };
}
