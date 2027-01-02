// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks found by words and by what they are, in one order on every page of them.
 *
 * @remarks
 * The plan given is already narrowed to the asker's rights, so a task they may not see is neither found nor counted.
 * The closest to the words come first, then the higher priority by the order of the workspace's list, then the older; the
 * key settles what is left, so a page never holds a task of another. One who is not sent that list gets no order by it.
 *
 * @security one who searches - only the plan they may see is looked through, for the words found in none of it too
 */
import { priorityOf, type GanttItem, type GanttPlan, type PriorityChoice } from '@vikha/domain';
import { byKeys } from './days.ts';
import { tasksAsked, type TaskAsk } from './taskAsk.ts';
import { waitsOnIn } from './taskWaits.ts';
import { wordsFound } from './wordsInTasks.ts';

/** What stands for a day, or a priority, that is not known: after every day there is, and no priority's id. */
const UNKNOWN = '~';

/**
 * The part of the tasks found that is asked for: how many to leave out before it, and the most it holds.
 *
 * @remarks
 * It is counted over the tasks as they are then, so one that is found no more moves those after it a place up.
 */
export interface FoundPage {
  readonly skip: number;
  readonly limit: number;
}

/** A task found. */
export interface TaskFound {
  readonly item: GanttItem;
  /** Who does it by the name, one the plan does not list by the id; null for nobody. */
  readonly doneBy: string | null;
  /** The keys of the tasks it waits on to be started; null for one closed to the asker. */
  readonly waitsOn: readonly (string | null)[];
}

/** One page of the tasks found. */
export interface TasksFound {
  /** How many were found in all. */
  readonly total: number;
  /** How many to leave out for the next page; null when there is none. */
  readonly next: number | null;
  readonly tasks: readonly TaskFound[];
  /** What the ask named that is not known, a sentence each. */
  readonly unknown: readonly string[];
  /** The words no task holds, as they were said. */
  readonly missing: readonly string[];
}

/** The place of each task's priority in the workspace's list; one with none has the priority a new task of its project gets. */
function placesIn({ work, projects }: GanttPlan): (item: GanttItem) => number {
  const { priorities = [], priority = UNKNOWN } = work ?? {};
  const order = priorities.map(({ id }) => id);
  const choices = new Map<GanttItem['project'], PriorityChoice | undefined>(
    projects.map((project) => [project.id, project.priorities]),
  );
  return ({ project, priority: own = null }) =>
    order.indexOf(priorityOf({ priorities, priority }, choices.get(project), own));
}

/** What tells the older of two tasks: when it was made, to the minute where that is known. */
function madeAt({ made, created }: GanttItem): string {
  return made?.at ?? created ?? UNKNOWN;
}

/** The page of the tasks the ask finds in the plan. */
export function tasksFound(plan: GanttPlan, ask: TaskAsk, { skip, limit }: FoundPage): TasksFound {
  const { distances, missing } = wordsFound(plan.items, ask.words ?? '');
  const { isAsked, unknown } = tasksAsked(plan, ask);
  const placeOf = placesIn(plan);
  const found = plan.items
    .map((item) => ({ item, distance: distances.get(item.key) }))
    .filter(({ item, distance }) => distance !== undefined && isAsked(item))
    .toSorted(byKeys(({ item, distance = 0 }) => [distance, placeOf(item), madeAt(item), item.key.length, item.key]));
  const waitsOn = waitsOnIn(plan);
  const names = new Map(plan.people.map(({ id, name }) => [id, name]));
  const tasks = found.slice(skip, skip + limit).map(({ item }) => ({
    item,
    doneBy: item.assignee === null ? null : (names.get(item.assignee) ?? item.assignee),
    waitsOn: waitsOn(item),
  }));
  const end = skip + limit;
  return { total: found.length, next: end < found.length ? end : null, tasks, unknown, missing };
}
