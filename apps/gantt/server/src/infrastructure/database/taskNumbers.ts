// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The keys of the tasks kept in Vikha in the database: a counter a start, and a row a key, one present for each task.
 *
 * @remarks
 * Whoever takes or changes a key holds the lock of the workspace's tasks till the transaction ends, so a counter read
 * here is written over as it was read. A save of a project holds the lock of the projects before it takes this one; no
 * save of a task takes that one, so neither waits for the other in a circle.
 */
import { sql } from 'kysely';
import { goneElsewhere, type TasksHeld, type TasksWritten } from '../../domain/ownTasks.ts';
import type { StartHeld, TaskKeys } from '../../domain/projectKeys.ts';
import {
  counterFor,
  counterOf,
  keyNext,
  keysNext,
  renumbered,
  type KeysBeside,
  type StartCounter,
} from '../../domain/taskNumbers.ts';
import type { In } from './queries.ts';
import { heldUnder } from './rows.ts';

/** A task's row by the keys it has and had. */
interface TaskNumbered extends Required<TaskKeys> {
  readonly id: string;
}

/** Hold the workspace's tasks until this transaction ends, once every save of them before it did. */
export async function holdTasks({ db, scope }: In): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('tasks'), hashtext((${scope})::text))`.execute(db);
}

/** Every counter of the workspace. */
async function countersOf({ db, scope }: In): Promise<StartCounter[]> {
  return db
    .selectFrom('task_numbers')
    .select(['prefix', 'next_number as next', 'is_shared as isShared'])
    .where('workspace_id', '=', scope)
    .execute();
}

/** Keep the counter as it is now. */
async function keepCounter({ db, scope }: In, { prefix, next, isShared }: StartCounter): Promise<void> {
  await sql`INSERT INTO task_numbers (workspace_id, prefix, next_number, is_shared)
    VALUES (${scope}, ${prefix}, ${next}, ${isShared}) ON CONFLICT (workspace_id, prefix)
    DO UPDATE SET next_number = excluded.next_number, is_shared = excluded.is_shared, updated_at = now()`.execute(db);
}

/** Call each of these tasks by this key from now on, by the id of its row; the one it had still leads to it. */
async function callBy({ db, scope }: In, called: readonly (readonly [string, string])[]): Promise<void> {
  const [ids, keys] = [called.map(([id]) => id), called.map(([, key]) => key)];
  await sql`UPDATE task_keys SET is_present = false WHERE workspace_id = ${scope} AND is_present
    AND task_id = ANY(${ids}::uuid[])`.execute(db);
  await sql`INSERT INTO task_keys (workspace_id, task_id, task_key, is_present)
    SELECT (${scope})::uuid, task_id, task_key, true FROM unnest(${ids}::uuid[], ${keys}::text[]) AS called (task_id, task_key)
    ON CONFLICT (workspace_id, task_key) DO UPDATE SET is_present = true`.execute(db);
}

/**
 * What the keys of the workspace's tasks start with, those they had before too, each start of a project once.
 *
 * @perf the database tells the starts apart: a project is changed without its tasks being read
 */
export async function startsTaken({ db, scope }: In): Promise<StartHeld[]> {
  const { rows } =
    await sql<StartHeld>`SELECT DISTINCT regexp_replace(task_keys.task_key, '-[^-]*$', '') AS start, tasks.project
    FROM task_keys JOIN tasks ON tasks.workspace_id = task_keys.workspace_id AND tasks.id = task_keys.task_id
    WHERE task_keys.workspace_id = ${scope} ORDER BY start, tasks.project`.execute(db);
  return rows;
}

/** Every task of the project by the keys it has and had, in the order they were made. */
export async function tasksNumbered({ db, scope }: In, project: string): Promise<TaskNumbered[]> {
  const read = sql<TaskNumbered>`SELECT tasks.id, tasks.project, present.task_key AS key,
      ARRAY(SELECT former.task_key FROM task_keys AS former WHERE former.workspace_id = tasks.workspace_id
        AND former.task_id = tasks.id AND NOT former.is_present ORDER BY former.created_at, former.task_key) AS "formerKeys"
    FROM tasks JOIN task_keys AS present ON present.workspace_id = tasks.workspace_id AND present.task_id = tasks.id
      AND present.is_present
    WHERE tasks.workspace_id = ${scope} AND tasks.project = ${project} ORDER BY tasks.created_at, tasks.id`;
  return (await read.execute(db)).rows;
}

/** Number these tasks of one project under this key from now on, and the next ones made in it. */
export async function numberBy(at: In, key: string, tasks: readonly TaskNumbered[]): Promise<void> {
  const { called, counter } = renumbered(tasks, counterOf(await countersOf(at), key, false));
  await keepCounter(at, counter);
  await callBy(
    at,
    called.map(([{ id }, now]) => [id, now]),
  );
}

/** The key of the next task of this project, never given again once this transaction ends well. */
export async function keyTaken(
  at: In,
  {
    held,
    project,
    keys: beside,
  }: { readonly held: TasksHeld; readonly project: string | null; readonly keys: KeysBeside },
): Promise<string> {
  const { key, counter } = keyNext(counterFor({ counters: await countersOf(at), held }, project, beside));
  await keepCounter(at, counter);
  return key;
}

/** What a change of the tasks was made over: the tasks held, their rows by their keys, and what keys are made beside. */
interface Moving {
  readonly held: TasksHeld;
  readonly ids: ReadonlyMap<string, string>;
  readonly keys: KeysBeside;
}

/** Call the tasks a change sent to a project with a key by its next ones; the key the change's task is called by. */
export async function keyedAnew(at: In, written: TasksWritten, { held, ids, keys: beside }: Moving): Promise<string> {
  const gone = goneElsewhere(held, written);
  const [first] = gone;
  if (first === undefined) return written.about;
  const from = counterFor({ counters: await countersOf(at), held }, first.draft.project, beside);
  if (from.isShared) return written.about;
  const { called, counter } = keysNext(from, gone);
  await keepCounter(at, counter);
  await callBy(
    at,
    called.map(([{ key }, now]) => [heldUnder(ids, key), now]),
  );
  const { about } = written;
  return heldUnder(new Map([[about, about], ...called.map(([{ key }, now]) => [key, now] as const)]), about);
}
