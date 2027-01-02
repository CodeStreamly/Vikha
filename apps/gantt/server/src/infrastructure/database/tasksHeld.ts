// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tasks kept in Vikha as held in the database, with their keys and the links between them. */
import { byText } from '../../domain/days.ts';
import type { KeptLink } from '../../domain/keptLinks.ts';
import type { TasksHeld } from '../../domain/ownTasks.ts';
import { linkOf } from './linkRows.ts';
import type { In } from './queries.ts';
import { knownBy, taskOf, type KeysHeld } from './taskRows.ts';
import { linksRead, tasksRead, type TaskRead, type TasksKept, type TasksRead } from './tasksRead.ts';
import type { WorkHeld } from './workHeld.ts';

/** The tasks and the links as held, and the ids of the tasks' rows by every key each has or had. */
interface RowsHeld extends Pick<TasksHeld, 'tasks' | 'links' | 'linkGone'> {
  readonly ids: ReadonlyMap<string, string>;
  /** The rows they were made of. */
  readonly read: TasksRead;
}

/** The keys a task is found by beside its own: those it had, and its own too once it was called by another after it. */
function formerOf({ keys }: TaskRead): string[] {
  const newest = keys.at(-1);
  return keys.filter((one) => !one.isPresent || one !== newest).map(({ key }) => key);
}

/** Every key of the tasks, by the ids of their rows and the other way round. */
function keysHeld(
  read: readonly (readonly [string, TaskRead])[],
): Pick<KeysHeld, 'keyOf' | 'formerOf'> & Pick<RowsHeld, 'ids'> {
  return {
    ids: new Map(read.flatMap(([id, { keys }]) => keys.map(({ key }) => [key, id]))),
    keyOf: new Map(
      read.flatMap(([id, { keys }]) => keys.filter(({ isPresent }) => isPresent).map(({ key }) => [id, key])),
    ),
    formerOf: new Map(read.map(([id, one]) => [id, formerOf(one)])),
  };
}

/** The links there are, and those taken away. */
async function linksHeld(
  at: In,
  { links: held }: TasksKept,
  keyOf: KeysHeld['keyOf'],
): Promise<Pick<RowsHeld, 'links' | 'linkGone'>> {
  const rows = await linksRead(at, held);
  const there = rows.filter((row) => row.removed_at === null);
  const gone = new Map(rows.filter((row) => row.removed_at !== null).map((row) => [row.id, row]));
  return {
    links: there.map((row) => linkOf(row, keyOf)),
    linkGone: (id): KeptLink | undefined => {
      const row = gone.get(id);
      return row === undefined ? undefined : linkOf(row, keyOf);
    },
  };
}

/**
 * Every task of the workspace, in the order they were made, and its links, only those read that differ from what is
 * held already.
 */
export async function tasksHeld(at: In, work: WorkHeld, held: TasksKept): Promise<RowsHeld> {
  const read = await tasksRead(at, held.tasks);
  const inOrder = [...read].sort(([id, one], [otherId, other]) => one.madeAt - other.madeAt || byText(id, otherId));
  const { ids, ...keys } = keysHeld(inOrder);
  const links = await linksHeld(at, held, keys.keyOf);
  const known = knownBy(work);
  return { ids, tasks: inOrder.map(([, { row }]) => taskOf(row, keys, known)), ...links, read };
}
