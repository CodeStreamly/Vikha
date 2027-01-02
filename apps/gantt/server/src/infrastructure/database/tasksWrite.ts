// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change of the tasks kept in Vikha keeps, written in its transaction: the tasks, their links and the lines of
 * their histories.
 */
import { sql } from 'kysely';
import type { OwnTask, TasksWritten } from '../../domain/ownTasks.ts';
import { writeLinks } from './linksWrite.ts';
import type { In } from './queries.ts';
import { heldUnder, inPortions, insertRows } from './rows.ts';
import { changedColumns, lineRow, rowOf } from './taskRows.ts';
import type { WorkHeld } from './workHeld.ts';

/** The rows a change of the tasks is written over: the tasks', the lists', and the minute it is made. */
export interface Over {
  readonly ids: ReadonlyMap<string, string>;
  readonly work: WorkHeld;
  /** Absent when the lines of the change, or the tasks it makes, say it. */
  readonly at?: string;
  /** The id a new task was asked for with. */
  readonly asked?: string | null;
}

/** What a change of the tasks writes. */
type Writing = Pick<TasksWritten, 'tasks' | 'lines' | 'links'>;

/** Write each of these tasks, new or over its row. */
async function writeRows(
  { db, scope }: In,
  { tasks, lines }: Writing,
  { ids, work, at, asked = null }: Over,
): Promise<void> {
  const idOf = (key: string): string => heldUnder(ids, key);
  const keysOf = (list: WorkHeld['rows']['statuses' | 'types']): ReadonlyMap<string, string> =>
    new Map(list.map((row) => [row.id, row.key]));
  const [types, statuses] = [keysOf(work.rows.types), keysOf(work.rows.statuses)];
  const rows = tasks.map((task: OwnTask) => {
    const { parent, kind, state } = task.draft;
    const place = { type: heldUnder(types, kind), status: heldUnder(statuses, state) };
    return rowOf(
      task,
      { id: idOf(task.key), parent: parent === null ? null : idOf(parent), ...place },
      at ?? lines[0]?.change.at ?? task.made.at,
    );
  });
  await inPortions(rows, (some) =>
    db
      .insertInto('tasks')
      .values(some.map((row) => ({ ...row, workspace_id: scope, asked_as: asked })))
      .onConflict((on) => on.column('id').doUpdateSet({ ...changedColumns(), updated_at: sql<string>`now()` }))
      .execute(),
  );
}

/**
 * Say of the tasks that got a line and are not written otherwise that they changed then: a link made is of both its
 * tasks.
 */
async function touch({ db, scope }: In, { tasks, lines }: Writing, ids: Over['ids']): Promise<void> {
  const whole = new Set(tasks.map(({ key }) => key));
  const told = lines.filter(({ key }) => !whole.has(key));
  const [first] = told;
  if (first === undefined) return;
  const touched = [...new Set(told.map(({ key }) => heldUnder(ids, key)))];
  await sql`UPDATE tasks SET changed_at = greatest(changed_at, ${first.change.at}::timestamp), updated_at = now()
    WHERE workspace_id = ${scope} AND id = ANY(${touched}::uuid[])`.execute(db);
}

/**
 * Write what a change keeps, each kind in as few statements as take it: the tasks, then their links, then the lines.
 */
export async function writeTasks(into: In, written: Writing, over: Over): Promise<void> {
  const { lines, links } = written;
  await writeRows(into, written, over);
  if (links !== undefined) await writeLinks(into, links, over.ids);
  const logged = lines.map(({ key, change }) => ({
    ...lineRow(change, heldUnder(over.ids, key)),
    workspace_id: into.scope,
  }));
  await insertRows(into.db, 'task_log', logged);
  await touch(into, written, over.ids);
}
