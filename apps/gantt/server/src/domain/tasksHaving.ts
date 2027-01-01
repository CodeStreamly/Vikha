// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks that have a status, a type or a priority, as an agent reads them before it goes: how many there are, a page of
 * them, and the mark of the reading, which a removal takes in place of their keys.
 *
 * @remarks
 * A task a tracker keeps is only counted: it goes by the tracker's own word, and no removal moves it. A milestone kept in
 * Vikha that the reader sees by its name and dates alone tells neither its status nor its type, so it is not counted.
 */
import type { GanttItem, WorkEntry } from '@vikha/domain';
import { tasksMark } from './answeredTasks.ts';
import { meant, type Entry } from './entriesSaid.ts';
import type { RankedWork } from './keptWork.ts';
import { itemsWith } from './workCounts.ts';

/** Which tasks are read. */
export interface HavingAsked {
  readonly list: WorkEntry['list'] | 'priorities';
  /** The entry they have, by its id or its name. */
  readonly entry: string;
  /** The id of the project they are of; null for every one. */
  readonly project: string | null;
  /** The page, from one. */
  readonly page: number;
}

/** What is told of a task that has the entry. */
type TaskTold = Pick<GanttItem, 'key' | 'title' | 'project' | 'assignee' | 'kind' | 'state' | 'priority'>;

/** The tasks that have the entry. */
export interface TasksHaving {
  readonly entry: Entry;
  /** How many tasks kept in Vikha have it. */
  readonly tasks: number;
  /** How many a tracker keeps count in it. */
  readonly tracked: number;
  readonly page: number;
  readonly pages: number;
  /** The mark of the reading of all of them. */
  readonly mark: string;
  readonly shown: readonly TaskTold[];
}

/** The tasks as the one asking sees them, and the ids of the projects kept in Vikha. */
interface ItemsSeen {
  readonly items: readonly GanttItem[];
  readonly own: ReadonlySet<GanttItem['project']>;
}

/** The most tasks a page shows. */
const PAGE = 100;

/** What a refusal calls an entry of each list. */
const NOUNS = { statuses: 'status', types: 'type', priorities: 'priority' } as const;

/** The entry asked, and those of the tasks that have it. */
function found(
  lists: RankedWork,
  items: readonly GanttItem[],
  { list, entry: said }: HavingAsked,
): readonly [Entry, readonly GanttItem[]] {
  if (list === 'priorities') {
    const entry = meant(lists.priorities, said, NOUNS[list]);
    return [entry, items.filter(({ priority }) => priority === entry.id)];
  }
  if (list === 'types') {
    const entry = meant(lists.types, said, NOUNS[list]);
    return [entry, itemsWith(lists, items, { list, entry })];
  }
  const entry = meant(lists.statuses, said, NOUNS[list]);
  return [entry, itemsWith(lists, items, { list, entry })];
}

/** What is told of the task. */
function toldOf({ key, title, project, assignee, kind, state, priority }: GanttItem): TaskTold {
  return {
    key,
    title,
    project,
    assignee,
    ...(kind && { kind }),
    ...(state && { state }),
    ...(priority && { priority }),
  };
}

/**
 * Those of these tasks that have the entry asked, a page of them.
 *
 * @throws RefusedError with what there is when nothing in the list is called so.
 */
export function tasksHaving(lists: RankedWork, seen: ItemsSeen, asked: HavingAsked): TasksHaving {
  const { project, page } = asked;
  const [{ id, name }, having] = found(lists, seen.items, asked);
  const among = having.filter((item) => project === null || item.project === project);
  const own = among.filter(({ state }) => state !== undefined);
  const tracked = among.filter((item) => item.state === undefined && !seen.own.has(item.project));
  return {
    ...{ entry: { id, name }, tasks: own.length, tracked: tracked.length },
    ...{ page, pages: Math.ceil(own.length / PAGE), mark: tasksMark(own) },
    shown: own.slice((page - 1) * PAGE, page * PAGE).map(toldOf),
  };
}
