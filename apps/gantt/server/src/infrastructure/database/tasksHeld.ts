// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tasks kept in Vikha as held in the database, with their keys and the keys they block, one query a table. */
import type { OwnTask } from '../../domain/ownTasks.ts';
import { minuteOf } from './connection.ts';
import type { In } from './queries.ts';
import { linesBy } from './rows.ts';
import { knownBy, taskOf, type KeysHeld } from './taskRows.ts';
import type { WorkHeld } from './workHeld.ts';

/** The tasks as held, and the ids of their rows by every key each has or had. */
interface RowsHeld {
  readonly tasks: readonly OwnTask[];
  readonly ids: ReadonlyMap<string, string>;
  /** When each last changed, by its row's id. */
  readonly changed: ReadonlyMap<string, string>;
}

/** Every key of the workspace's tasks, and every key they block, a task kept in Vikha by the key it has now. */
async function keysHeld({ db, scope }: In): Promise<KeysHeld & Pick<RowsHeld, 'ids'>> {
  const keys = await db
    .selectFrom('task_keys')
    .select(['task_id', 'task_key', 'is_present'])
    .where('workspace_id', '=', scope)
    .orderBy('created_at')
    .orderBy('task_key')
    .execute();
  const links = await db
    .selectFrom('task_links')
    .select(['task_id', 'blocks_key'])
    .where('workspace_id', '=', scope)
    .orderBy('position')
    .execute();
  const ids = new Map(keys.map((row) => [row.task_key, row.task_id]));
  const newest = new Map(keys.map((row) => [row.task_id, row.task_key]));
  const present = keys.filter((row) => row.is_present);
  const former = keys.filter((row) => !row.is_present || newest.get(row.task_id) !== row.task_key);
  const keyOf = new Map(present.map((row) => [row.task_id, row.task_key]));
  const keyNow = new Map(keys.map((row) => [row.task_key, keyOf.get(row.task_id)]));
  return {
    ids,
    keyOf,
    formerOf: linesBy(
      former,
      (row) => row.task_id,
      (row) => row.task_key,
    ),
    blocksOf: linesBy(
      links,
      (row) => row.task_id,
      ({ blocks_key: key }) => keyNow.get(key) ?? key,
    ),
  };
}

/** Every task of the workspace, in the order they were made. */
export async function tasksHeld(at: In, work: WorkHeld): Promise<RowsHeld> {
  const { ids, ...keys } = await keysHeld(at);
  const rows = await at.db
    .selectFrom('tasks')
    .selectAll()
    .where('workspace_id', '=', at.scope)
    .orderBy('created_at')
    .orderBy('id')
    .execute();
  const known = knownBy(work);
  return {
    ids,
    tasks: rows.map((row) => taskOf(row, keys, known)),
    changed: new Map(rows.map((row) => [row.id, minuteOf(row.changed_at)])),
  };
}
