// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types of a workspace's tasks in the database: one row each, and one per status a type goes through
 * where it does not go through every one.
 *
 * @remarks
 * An entry the workspace started with is known outside by its word, any other by its row's id; the row's id of the
 * first never leaves. The rows are the lists: one removed is gone, and nothing here puts a starting entry back.
 */
import { randomUUID } from 'node:crypto';
import { canonical, type WorkLists, type WorkStatus, type WorkType } from '@vikha/domain';
import { sql } from 'kysely';
import type { WorkChanging, WorkReason, WorkStore } from '../../application/ports.ts';
import { withoutExample, type WorkChanged } from '../../domain/changingWork.ts';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import { movedTasks, leftWithout } from '../../domain/movedTasks.ts';
import type { ChangeMade } from '../../domain/taskLines.ts';
import { TasksLeftError } from '../../domain/taskRefusals.ts';
import { filled } from '../../domain/values.ts';
import { changing } from './changes.ts';
import type { HeldRecords } from './heldRecords.ts';
import type { In } from './queries.ts';
import { writeTasks } from './tasks.ts';
import { tasksHeld } from './tasksHeld.ts';
import { TasksHeldStore, type TaskRead } from './tasksRead.ts';
import { workHeld, workHeldInTurn, type WorkHeld } from './workHeld.ts';
import { keepLine } from './workspaceLog.ts';
import { holdWorkspace } from './workspaceRow.ts';

/** The entries that are not in the list after. */
function lost<Entry extends { readonly id: string }>(
  before: readonly Entry[],
  after: readonly { readonly id: string }[],
): Entry[] {
  return before.filter(({ id }) => !after.some((one) => one.id === id));
}

/** What a list lost and what is new or other in it, given what was held. */
function differing<Entry extends WorkStatus | WorkType>(
  before: readonly Entry[],
  after: readonly Entry[],
): { readonly gone: Entry[]; readonly touched: Entry[] } {
  return {
    gone: lost(before, after),
    touched: after.filter((one) => !before.some((kept) => canonical(kept) === canonical(one))),
  };
}

/** Where an entry's row is: its id, its place in the list, and whether the example added it and nobody changed it. */
interface Place {
  readonly key: string;
  readonly position: number;
  readonly isExample: boolean;
}

/** The lists after a change, the entry it was made to and whether the example made it. */
interface Made extends Pick<WorkChanged, 'work' | 'about'> {
  readonly isExample: boolean;
}

/** Finds an entry's row by the id it is known by, the one it has or a new last one; the entry changed is its changer's. */
function placing(
  rows: readonly (Place & { readonly id: string })[],
  { about, isExample }: Made,
): (entry: { readonly id: string }) => Place {
  const position = Math.max(-1, ...rows.map((row) => row.position)) + 1;
  return ({ id }) => {
    const row = rows.find((one) => one.id === id);
    if (row === undefined) return { key: id, position, isExample };
    return { key: row.key, position: row.position, isExample: id === about ? isExample : row.isExample };
  };
}

/** Delete the rows of the workspace with one of these ids in the column; nothing for none. */
async function drop(
  { db, scope }: In,
  [table, column]: readonly ['task_statuses' | 'task_types', 'id'] | readonly ['task_type_statuses', 'task_type_id'],
  places: readonly Pick<Place, 'key'>[],
): Promise<void> {
  if (places.length === 0) return;
  const keys = places.map(({ key }) => key);
  await sql`DELETE FROM ${sql.table(table)} WHERE workspace_id = ${scope}
    AND ${sql.ref(column)} = ANY(${keys}::uuid[])`.execute(db);
}

/** The word a starting entry is known by, which its row must be given again: one with neither word nor name is refused. */
function wordOf(id: string, key: string): string | null {
  return id === key ? null : id;
}

/** What the row of a status and the row of a type both keep. */
interface EntryRow {
  readonly id: string;
  readonly workspace_id: In['scope'];
  readonly position: number;
  readonly word: string | null;
  readonly is_example: boolean;
  readonly name: string | null;
}

/** What the row of this entry, a status or a type, keeps at its place. */
function rowOf(
  scope: In['scope'],
  { id, name }: Pick<WorkStatus, 'id' | 'name'>,
  { key, position, isExample }: Place,
): EntryRow {
  return { id: key, workspace_id: scope, position, word: wordOf(id, key), is_example: isExample, name };
}

/** Insert or replace these rows, in one statement, a row replaced taking the column named beside its table too; none for none. */
async function writeRows(
  { db }: In,
  [table, own]: readonly ['task_statuses', 'means'] | readonly ['task_types', 'takes_every_status'],
  rows: readonly EntryRow[],
): Promise<void> {
  if (rows.length === 0) return;
  const replaced = {
    ...{ name: sql.ref<string | null>('excluded.name'), [own]: sql.ref(`excluded.${own}`) },
    ...{ is_example: sql.ref<boolean>('excluded.is_example'), updated_at: sql<string>`now()` },
  };
  const insert = db.insertInto(table).values(rows);
  await insert.onConflict((on) => on.column('id').doUpdateSet(replaced)).execute();
}

/** Insert which statuses these types go through, in one statement; none where each goes through every one. */
async function writeTaken(
  { db, scope }: In,
  types: readonly (WorkType & Place)[],
  statusAt: ReturnType<typeof placing>,
): Promise<void> {
  const rows = types.flatMap(({ key, statuses }) =>
    (statuses ?? []).map((id) => ({
      ...{ workspace_id: scope, task_type_id: key },
      task_status_id: statusAt({ id }).key,
    })),
  );
  if (rows.length > 0) await db.insertInto('task_type_statuses').values(rows).execute();
}

/**
 * Write the lists over those held: every row lost, new or other, each kind in one statement.
 *
 * @remarks
 * A status goes only once no type names it, and a type names one only once it is there: the keys between the tables
 * are checked at the end of each statement.
 */
async function write(at: In, { work: before, rows }: WorkHeld, made: Made): Promise<void> {
  const { work: after } = made;
  const [statusAt, typeAt] = [placing(rows.statuses, made), placing(rows.types, made)];
  const [statuses, types] = [differing(before.statuses, after.statuses), differing(before.types, after.types)];
  const touched = types.touched.map((type) => ({ ...type, ...typeAt(type) }));
  await drop(at, ['task_type_statuses', 'task_type_id'], touched);
  await drop(at, ['task_types', 'id'], types.gone.map(typeAt));
  await drop(at, ['task_statuses', 'id'], statuses.gone.map(statusAt));
  const statusRows = statuses.touched.map((one) => ({ ...rowOf(at.scope, one, statusAt(one)), means: one.means }));
  await writeRows(at, ['task_statuses', 'means'], statusRows);
  const typeRows = touched.map((one) => ({
    ...rowOf(at.scope, one, one),
    ...{ level: one.level, takes_every_status: one.statuses === null },
  }));
  await writeRows(at, ['task_types', 'takes_every_status'], typeRows);
  await writeTaken(at, touched, statusAt);
}

/** The lists after a change, where the tasks of what it removed go (null: nobody said), and who made it. */
interface Moving {
  readonly after: WorkLists;
  readonly to: string | null;
  readonly made: ChangeMade;
  /** The tasks as this server holds them. */
  readonly held: HeldRecords<TaskRead>;
}

/** Whether tasks may have to move, or to close or open: an entry is gone, or a status means something else. */
function isMoving(before: WorkLists, after: WorkLists): boolean {
  const isLess = lost(before.statuses, after.statuses).length + lost(before.types, after.types).length > 0;
  const meant = new Map(before.statuses.map(({ id, means }) => [id, means]));
  return isLess || after.statuses.some(({ id, means }) => (meant.get(id) ?? means) !== means);
}

/** Move the tasks a change of the lists moves, before the entry they stood in goes. */
async function moveTasks(at: In, before: WorkHeld, { after, to, made, held }: Moving): Promise<void> {
  if (!isMoving(before.work, after)) return;
  const { tasks, ids } = await tasksHeld(at, before, held);
  const left = leftWithout(tasks, after).length;
  if (left > 0 && to === null) throw new TasksLeftError(left);
  const moved = movedTasks(tasks, { before: before.work, after, to }, made);
  await writeTasks(at, moved, { ids, work: before, at: made.at });
}

/**
 * Take what the example added off the workspace's lists, in the transaction that deletes the example; what a task that
 * stays stands in stays with it.
 */
export async function dropExampleWork(at: In): Promise<void> {
  const held = await workHeldInTurn(at);
  const { work, rows } = held;
  const example = [...rows.statuses, ...rows.types].filter(({ isExample }) => isExample).map(({ id }) => id);
  if (example.length === 0) return;
  const { tasks } = await tasksHeld(at, held);
  const used = new Set(tasks.flatMap(({ draft: { kind, state } }) => [kind, state]));
  const left = withoutExample(
    work,
    example.filter((id) => !used.has(id)),
  );
  await drop(at, ['task_types', 'id'], lost(rows.types, left.types));
  await drop(at, ['task_statuses', 'id'], lost(rows.statuses, left.statuses));
}

/** The statuses and types of one workspace's tasks, a change of which may move the tasks. */
export class DbWork extends TasksHeldStore implements WorkStore {
  /** The lists as they are kept now. */
  async read(): Promise<WorkLists> {
    return (await workHeld(this.in())).work;
  }

  /**
   * Keep what the change makes of the lists held now, when it is any other, with its line in the workspace's history;
   * the lists after it.
   *
   * @throws RefusedError in a copy that holds no workspace; what the change throws, nothing kept.
   */
  change(change: WorkChanging, { isExample = false, moving, ...why }: WorkReason): Promise<WorkLists> {
    return changing(this.in(), async (trx) => {
      const at = this.in(trx);
      if (!(await holdWorkspace(at))) throw new RefusedError(NO_WORKSPACE);
      const before = await workHeldInTurn(at);
      const { summary, to = null, ...made } = change(before.work, randomUUID());
      if (summary === null) return before.work;
      const mover = { ...moving, comment: filled(why.comment) };
      await moveTasks(at, before, { after: made.work, to, made: mover, held: this.held });
      await write(at, before, { ...made, isExample });
      await keepLine(at, { ...why, summary });
      return (await workHeld(at)).work;
    });
  }
}
