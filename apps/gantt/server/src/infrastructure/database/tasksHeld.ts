// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tasks kept in Vikha as held in the database, with their keys and the keys they block. */
import { byText } from '../../domain/days.ts';
import type { OwnTask } from '../../domain/ownTasks.ts';
import type { In } from './queries.ts';
import { knownBy, taskOf, type KeysHeld } from './taskRows.ts';
import type { HeldRecords } from './heldRecords.ts';
import { noTasksHeld, tasksRead, type TaskRead, type TasksRead } from './tasksRead.ts';
import type { WorkHeld } from './workHeld.ts';

/** The tasks as held, and the ids of their rows by every key each has or had. */
interface RowsHeld {
  readonly tasks: readonly OwnTask[];
  readonly ids: ReadonlyMap<string, string>;
  /** The rows they were made of. */
  readonly read: TasksRead;
}

/** The keys a task is found by beside its own: those it had, and its own too once it was called by another after it. */
function formerOf({ keys }: TaskRead): string[] {
  const newest = keys.at(-1);
  return keys.filter((one) => !one.isPresent || one !== newest).map(({ key }) => key);
}

/** Every key of the tasks, and every key they block, a task kept in Vikha by the key it has now. */
function keysHeld(read: readonly (readonly [string, TaskRead])[]): KeysHeld & Pick<RowsHeld, 'ids'> {
  const keyOf = new Map(
    read.flatMap(([id, { keys }]) => keys.filter(({ isPresent }) => isPresent).map(({ key }) => [id, key])),
  );
  const ids = new Map(read.flatMap(([id, { keys }]) => keys.map(({ key }) => [key, id])));
  const keyNow = (key: string): string => {
    const id = ids.get(key);
    return (id === undefined ? undefined : keyOf.get(id)) ?? key;
  };
  return {
    ids,
    keyOf,
    formerOf: new Map(read.map(([id, one]) => [id, formerOf(one)])),
    blocksOf: new Map(read.map(([id, { blocks }]) => [id, blocks.map(keyNow)])),
  };
}

/** Every task of the workspace, in the order they were made, only those read that differ from what is held already. */
export async function tasksHeld(
  at: In,
  work: WorkHeld,
  held: HeldRecords<TaskRead> = noTasksHeld(),
): Promise<RowsHeld> {
  const read = await tasksRead(at, held);
  const inOrder = [...read].sort(([id, one], [otherId, other]) => one.madeAt - other.madeAt || byText(id, otherId));
  const { ids, ...keys } = keysHeld(inOrder);
  const known = knownBy(work);
  return { ids, tasks: inOrder.map(([, { row }]) => taskOf(row, keys, known)), read };
}
