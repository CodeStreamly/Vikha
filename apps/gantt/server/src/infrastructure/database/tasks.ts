// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha in the database: a row each, with its keys, the keys it blocks, a row a line of its history
 * and a row a comment.
 *
 * @remarks
 * Two saves of one workspace's tasks take turns on a lock of its tasks, so a task is checked against what the save
 * before it kept: nobody is put under a task that is going elsewhere. Each also shares the lock of the workspace's
 * lists, so no status or type goes while a task is being put into it; a change of the lists moves the tasks itself, in
 * its own transaction. Every table is read with one query, however many tasks there are, and only of the tasks that
 * differ from what this server holds of them (`heldRecords.ts`).
 */
import { randomUUID } from 'node:crypto';
import type { TaskChange } from '@vikha/domain';
import { sql, type Transaction } from 'kysely';
import type { CommentSaid, OwnTasksStore, TaskMaking } from '../../application/ports.ts';
import { threadOf } from '../../domain/commentThreads.ts';
import type { OwnTask, OwnTasks, TasksHeld, TasksWritten } from '../../domain/ownTasks.ts';
import { isKey } from '../../domain/projectKeys.ts';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import type { KeysBeside } from '../../domain/taskNumbers.ts';
import { TaskUnseenError } from '../../domain/taskRefusals.ts';
import { changing } from './changes.ts';
import { minuteOf } from './connection.ts';
import { ownProjects } from './ownProjects.ts';
import type { In } from './queries.ts';
import { heldUnder, inPortions } from './rows.ts';
import type { Database } from './schema.ts';
import { holdTasks, keyedAnew, keyTaken } from './taskNumbers.ts';
import { changedColumns, lineRow, rowOf } from './taskRows.ts';
import { tasksHeld } from './tasksHeld.ts';
import { TasksHeldStore, type TasksRead } from './tasksRead.ts';
import { workHeld, type WorkHeld } from './workHeld.ts';
import { holdWorkspace } from './workspaceRow.ts';

/** The rows a change of the tasks is written over: the tasks', the lists', and the minute it is made. */
interface Over {
  readonly ids: ReadonlyMap<string, string>;
  readonly work: WorkHeld;
  /** Absent when the lines of the change, or the tasks it makes, say it. */
  readonly at?: string;
  /** The id a new task was asked for with. */
  readonly asked?: string | null;
}

/** Write the keys each of these tasks blocks, in place of those it did. */
async function writeLinks({ db, scope }: In, tasks: readonly (readonly [string, OwnTask])[]): Promise<void> {
  const ids = tasks.map(([id]) => id);
  await sql`DELETE FROM task_links WHERE workspace_id = ${scope} AND task_id = ANY(${ids}::uuid[])`.execute(db);
  const rows = tasks.flatMap(([id, { draft }]) =>
    draft.blocks.map((key, position) => ({ workspace_id: scope, task_id: id, blocks_key: key, position })),
  );
  await inPortions(rows, (some) => db.insertInto('task_links').values(some).execute());
}

/** Write what a change keeps: each task, new or over its row, the keys it blocks, and the lines, each kind in as few statements as take them. */
export async function writeTasks(
  into: In,
  { tasks, lines }: Pick<TasksWritten, 'tasks' | 'lines'>,
  { ids, work, at, asked = null }: Over,
): Promise<void> {
  if (tasks.length === 0) return;
  const { db, scope } = into;
  const idOf = (key: string): string => heldUnder(ids, key);
  const keyOf = (list: WorkHeld['rows']['statuses' | 'types'], id: string): string =>
    heldUnder(new Map(list.map((row) => [row.id, row.key])), id);
  const rows = tasks.map((task) => {
    const { parent, kind, state } = task.draft;
    const place = { type: keyOf(work.rows.types, kind), status: keyOf(work.rows.statuses, state) };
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
  await writeLinks(
    into,
    tasks.map((task) => [idOf(task.key), task]),
  );
  const logged = lines.map(({ key, change }) => ({ ...lineRow(change, idOf(key)), workspace_id: scope }));
  await inPortions(logged, (some) => db.insertInto('task_log').values(some).execute());
}

/** The key of the task already made for this id, by which it is called now. */
async function madeBefore({ db, scope }: In, asked: string): Promise<string | undefined> {
  const made = db.selectFrom('tasks').select('id').where('workspace_id', '=', scope).where('asked_as', '=', asked);
  const keys = db.selectFrom('task_keys').select('task_key').where('workspace_id', '=', scope);
  const row = await keys.where('is_present', '=', true).where('task_id', '=', made).executeTakeFirst();
  return row?.task_key;
}

/** What a save starts from, everyone else's saves of the workspace's tasks waiting until its transaction ends. */
interface Turn {
  readonly at: In;
  readonly held: TasksHeld;
  readonly rows: Omit<Over, 'asked'>;
  readonly read: TasksRead;
}

/** The tasks of one workspace that are kept in Vikha. */
export class DbTasks extends TasksHeldStore implements OwnTasksStore {
  /** Every task with its history and its comments, and the lists they stand in, read at one moment. */
  all(): Promise<OwnTasks> {
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .execute(async (trx) => {
        const at = this.in(trx);
        const work = await workHeld(at);
        const { tasks, ids, read } = await tasksHeld(at, work, this.held);
        const told = tasks.map((task) => {
          const { history, comments, row } = heldUnder(read, heldUnder(ids, task.key));
          return { ...task, history, comments, changedAt: minuteOf(row.changed_at) };
        });
        return { tasks: told, work: work.work };
      });
  }

  /**
   * Keep the task `make` makes, under the next key of its project; its key, or that of the task made for the same `asked`.
   *
   * @remarks
   * Two makings of one workspace take turns, so the second of two at once reads the task of the first; the database
   * keeps one task an id whatever happens.
   *
   * @throws RefusedError in a copy that holds no workspace; what `make` throws, nothing kept.
   */
  make({ keys, project, make, asked }: TaskMaking): Promise<string> {
    return this.#inTurn(async ({ at, held, rows }) => {
      const before = asked === null ? undefined : await madeBefore(at, asked);
      if (before !== undefined) return before;
      const key = await keyTaken(at, { held, project: project(held), keys });
      const [id, written] = [randomUUID(), make(held, key)];
      const ids = new Map([...rows.ids, [key, id]]);
      await writeTasks(at, written, { ...rows, ids, asked });
      await at.db
        .insertInto('task_keys')
        .values({ workspace_id: at.scope, task_id: id, task_key: key, is_present: true })
        .execute();
      return key;
    });
  }

  /**
   * Keep what the change makes of the tasks held now, with the lines of their histories; the key its task is called by.
   *
   * @throws RefusedError in a copy that holds no workspace; what the change throws, nothing kept.
   */
  change(change: (held: TasksHeld) => TasksWritten, keys: KeysBeside): Promise<string> {
    return this.#inTurn(async ({ at, held, rows }) => {
      const written = change(held);
      await writeTasks(at, written, rows);
      return keyedAnew(at, written, { held, ids: rows.ids, keys });
    });
  }

  /**
   * Keep the comment on its task, which changed with it; the key the task is called by.
   *
   * @throws TaskUnseenError when the workspace is no more; what `find` throws, nothing kept.
   */
  say({ key, find, text, by, at, to, agent }: CommentSaid): Promise<string> {
    return this.#inTurn(async ({ at: { db, scope }, held, rows, read }) => {
      const task = find(held);
      const id = heldUnder(rows.ids, task.key);
      const thread = threadOf(heldUnder(read, id).comments, to);
      await db
        .insertInto('task_comments')
        .values({
          workspace_id: scope,
          task_id: id,
          thread_id: thread,
          said: text,
          by_person: by,
          at,
          agent: agent ?? null,
        })
        .execute();
      await sql`UPDATE tasks SET changed_at = greatest(changed_at, ${at}::timestamp), updated_at = now()
        WHERE workspace_id = ${scope} AND id = ${id}::uuid`.execute(db);
      return task.key;
    }, new TaskUnseenError(key));
  }

  /** Run a save of the tasks once every save before it ended, over what they kept; `gone` thrown without a workspace. */
  #inTurn<Kept>(save: (turn: Turn) => Promise<Kept>, gone: Error = new RefusedError(NO_WORKSPACE)): Promise<Kept> {
    return changing(this.in(), async (trx: Transaction<Database>) => {
      const at = this.in(trx);
      if (!(await holdWorkspace(at))) throw gone;
      await sql`SELECT pg_advisory_xact_lock_shared(hashtext('work'), hashtext((${at.scope})::text))`.execute(trx);
      await holdTasks(at);
      const work = await workHeld(at);
      const { tasks, ids, read } = await tasksHeld(at, work, this.held);
      const own = [...(await ownProjects(at))];
      const projects = new Map(own.map(([project, code]) => [project, code !== null && isKey(code) ? code : null]));
      const historyOf = (key: string): readonly TaskChange[] => heldUnder(read, heldUnder(ids, key)).history;
      const held = { tasks, work: work.work, projects, historyOf };
      return save({ at, held, rows: { ids, work }, read });
    });
  }
}
