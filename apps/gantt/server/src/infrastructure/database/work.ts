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
import {
  canonical,
  WORK_LEVELS,
  WORK_MEANINGS,
  workInOrder,
  type WorkLists,
  type WorkStatus,
  type WorkType,
} from '@vikha/domain';
import { sql } from 'kysely';
import { z } from 'zod';
import type { WorkChanging, WorkReason, WorkStore } from '../../application/ports.ts';
import { withoutExample, type WorkChanged } from '../../domain/changingWork.ts';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import { changing } from './changes.ts';
import { WorkspaceStore, type In } from './queries.ts';
import { keepLine } from './workspaceLog.ts';
import { holdWorkspace } from './workspaceRow.ts';

/** What every entry is read with: its row's id beside the one it is known by, and whether the example added it. */
const LISTED = {
  ...{ key: z.string(), position: z.number(), isExample: z.boolean() },
  ...{ id: z.string(), name: z.string().nullable() },
};

/** The lists as read, in one row. */
const ROW = z.object({
  statuses: z.array(z.object({ ...LISTED, means: z.enum(WORK_MEANINGS) })),
  types: z.array(z.object({ ...LISTED, level: z.enum(WORK_LEVELS), statuses: z.array(z.string()).nullable() })),
});

/** The lists held, and where each entry's row is. */
interface Held {
  readonly work: WorkLists;
  readonly rows: z.infer<typeof ROW>;
}

/** The lists of the workspace, read in one statement, so a type names no status another change took meanwhile. */
async function held({ db, scope }: In): Promise<Held> {
  const { rows } = await sql`SELECT
    (SELECT coalesce(jsonb_agg(jsonb_build_object('key', id, 'position', position, 'id', coalesce(word, id::text),
        'isExample', is_example, 'name', name, 'means', means) ORDER BY position), '[]'::jsonb)
      FROM task_statuses WHERE workspace_id = ${scope}) AS statuses,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('key', id, 'position', position, 'id', coalesce(word, id::text),
        'isExample', is_example, 'name', name, 'level', level, 'statuses', CASE WHEN takes_every_status THEN NULL ELSE (
          SELECT coalesce(jsonb_agg(coalesce(s.word, s.id::text) ORDER BY s.position), '[]'::jsonb)
          FROM task_type_statuses AS taken JOIN task_statuses AS s ON s.id = taken.task_status_id
          WHERE taken.workspace_id = ${scope} AND taken.task_type_id = task_types.id) END) ORDER BY position), '[]'::jsonb)
      FROM task_types WHERE workspace_id = ${scope}) AS types`.execute(db);
  const read = ROW.parse(rows[0]);
  const work = workInOrder({
    statuses: read.statuses.map(({ id, name, means }) => ({ id, name, means })),
    types: read.types.map(({ id, name, level, statuses }) => ({ id, name, level, statuses })),
  });
  return { work, rows: read };
}

/** Everyone else's changes of the workspace's lists wait until this transaction ends. */
async function heldInTurn(at: In): Promise<Held> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('work'), hashtext((${at.scope})::text))`.execute(at.db);
  return held(at);
}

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
async function write(at: In, { work: before, rows }: Held, made: Made): Promise<void> {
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

/** Take what the example added off the workspace's lists, in the transaction that deletes the example. */
export async function dropExampleWork(at: In): Promise<void> {
  const { work, rows } = await heldInTurn(at);
  const example = [...rows.statuses, ...rows.types].filter(({ isExample }) => isExample).map(({ id }) => id);
  const left = withoutExample(work, example);
  await drop(at, ['task_types', 'id'], lost(rows.types, left.types));
  await drop(at, ['task_statuses', 'id'], lost(rows.statuses, left.statuses));
}

/** The statuses and types of one workspace's tasks. */
export class DbWork extends WorkspaceStore implements WorkStore {
  /** The lists as they are kept now. */
  async read(): Promise<WorkLists> {
    return (await held(this.in())).work;
  }

  /**
   * Keep what the change makes of the lists held now, when it is any other, with its line in the workspace's history;
   * the lists after it.
   *
   * @throws RefusedError in a copy that holds no workspace; what the change throws, nothing kept.
   */
  change(change: WorkChanging, { isExample = false, ...why }: WorkReason): Promise<WorkLists> {
    return changing(this.in(), async (trx) => {
      const at = this.in(trx);
      if (!(await holdWorkspace(at))) throw new RefusedError(NO_WORKSPACE);
      const before = await heldInTurn(at);
      const { summary, ...made } = change(before.work, randomUUID());
      if (summary === null) return before.work;
      await write(at, before, { ...made, isExample });
      await keepLine(at, { ...why, summary });
      return (await held(at)).work;
    });
  }
}
