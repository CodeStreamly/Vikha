// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha said in words, as an agent says it: its project, its type, its status and its priority by what
 * each is called, and any task it names by a key that one has or had.
 *
 * @remarks
 * The type, the status and the priority are looked up in the lists held as the save is made, the project and the tasks
 * on the plan as the person asking sees it. A key no task there has is left as it was said, for the rules of the save to refuse.
 *
 * @security every project and task named - one the person asking does not see is told as one there is none of, and no
 *   type or status is chosen by it
 */
import type { GanttItem, GanttPlan, TaskAdding, TaskDraft, WorkLevel, WorkLists, WorkStatus } from '@vikha/domain';
import { prioritiesIn, type KeptWork } from './keptWork.ts';
import { standingOf, type TasksHeld } from './ownTasks.ts';
import type { LinksAsked } from './savingLinks.ts';
import { projectNamed } from './projects.ts';
import { RefusedError } from './recording.ts';
import { TaskRefusedError } from './taskRefusals.ts';
import { nearestStatus } from './workCounts.ts';
import { meant } from './entriesSaid.ts';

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

/** What a task's words are looked up in beside the plan: the lists, and the project it is of when no other is said. */
interface SaidOver {
  readonly work: KeptWork;
  readonly project: string | null;
}

/** The place said: its project by the id, the task over it by the key it has now. */
function placeMeant(seen: Seen, { project, parent }: Partial<TaskDraft>): Partial<TaskDraft> {
  return {
    ...(typeof project === 'string' ? { project: projectMeant(seen, project) } : {}),
    ...(typeof parent === 'string' ? { parent: keyMeant(seen, parent) } : {}),
  };
}

/**
 * The fields said, each name among them as the id or the key of what it names; a priority one of the task's project.
 *
 * @throws RefusedError with what there is when a project, a type, a status or a priority is called so by none, or by
 *   more than one.
 */
export function fieldsMeant<Said extends Partial<TaskDraft>>(
  { work, project: own }: SaidOver,
  seen: Seen,
  said: Said,
): Said {
  const { kind, state, priority } = said;
  const place = placeMeant(seen, said);
  const { priorities } = prioritiesIn(work, place.project ?? own);
  return {
    ...said,
    ...place,
    ...(kind === undefined ? {} : { kind: meant(work.types, kind, 'type').id }),
    ...(state === undefined ? {} : { state: meant(work.statuses, state, 'status').id }),
    ...(typeof priority === 'string' ? { priority: meant(priorities, priority, 'priority of this project').id } : {}),
  };
}

/** The links said, their tasks by the keys they have now. */
export function linksMeant(seen: Seen, { blocks, ...said }: LinksAsked): LinksAsked {
  const meantBy = (key: string): string => keyMeant(seen, key);
  return {
    ...said,
    ...(said.add && { add: said.add.map(({ kind, from, to }) => ({ kind, from: meantBy(from), to: meantBy(to) })) }),
    ...(blocks && { blocks: { ...blocks, now: blocks.now.map(meantBy) } }),
  };
}

/** The type of a new task when none is said: a sub-task's under a task that is seen, else a task's. */
function kindUsual({ tasks, work }: TasksHeld, { items }: Seen, parent: string | null | undefined): string {
  const seen = items.find(({ key }) => key === parent);
  const over = tasks.find(({ key }) => key === seen?.key);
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
  const fields = fieldsMeant({ work: held.work, project: null }, seen, said);
  const { kind = kindUsual(held, seen, fields.parent) } = fields;
  return { ...said, ...fields, kind, state: fields.state ?? stateUsual(held.work, kind) };
}
