// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the money stores share: the rows a payment or a procurement owns, in order, and its log.
 *
 * @remarks
 * A payment owns its invoices, receipts and log; a procurement its client payments and log. Each owned table has
 * the owner's id in one column and the row's place in `position`, so one query reads any of them.
 */
import type { LogEntry } from '@vikha/domain';
import { sql, type Transaction } from 'kysely';
import type { Opened } from '../../application/ports.ts';
import { unchangedSince } from '../../domain/conflict.ts';
import { byText } from '../../domain/days.ts';
import type { HeldRecords } from './heldRecords.ts';
import { heldForSave, WorkspaceStore, type Db, type In, type Scope } from './queries.ts';
import { authoredOf, authoredRow, type LogRow } from './rows.ts';
import type { Database } from './schema.ts';

/** Who owns rows: a payment or a procurement. */
type Owner = 'payment' | 'cost';

/** Only this workspace's rows of the owners with these ids. */
function whereOwner(owner: Owner, ids: readonly string[], scope: Scope): ReturnType<typeof sql> {
  return sql`workspace_id = ${scope} AND ${sql.ref(`${owner}_id`)} = ANY(${ids}::text[])`;
}

/** A table of rows an owner holds, and the owner. */
interface Owned {
  readonly owner: Owner;
  readonly table: keyof Database;
}

/** The rows of one owned table that the owners with these ids hold, by owner and position. */
export async function ownedRows<Row>(
  { db, scope }: In,
  { owner, table }: Owned,
  ids: readonly string[],
): Promise<Row[]> {
  const key = sql.ref(`${owner}_id`);
  const result = await sql<Row>`SELECT * FROM ${sql.table(table)} WHERE ${whereOwner(owner, ids, scope)}
    ORDER BY ${key}, position`.execute(db);
  return result.rows;
}

/** The owners' table, and who they are. */
interface Owners {
  readonly owner: Owner;
  readonly table: 'payments' | 'costs';
  /** For a table that keeps deleted rows: whether to read the deleted ones, or the others. */
  readonly deleted?: boolean;
}

/**
 * The owners with these ids, and their log.
 *
 * @remarks
 * The log is read first: a change kept between the two readings then shows on the owner with a log that lacks it, and a
 * save opened on that is refused. Read the other way round, the owner as it was would pass for the one changed, and the
 * save would undo the change.
 */
export async function ownersWithLog<Row>(at: In, of: Owners, ids: readonly string[]): Promise<[Row[], LogRow[]]> {
  const kept = of.deleted === undefined ? sql`TRUE` : sql`deleted = ${of.deleted}`;
  const query = sql<Row>`SELECT * FROM ${sql.table(of.table)} WHERE workspace_id = ${at.scope}
    AND id = ANY(${ids}::text[]) AND ${kept}`;
  const log = await logOf(at, of.owner, ids);
  return [(await query.execute(at.db)).rows, log];
}

/** What a line of a payment's log keeps beside its words; a procurement's keeps nothing. */
const BESIDE = ['terms_before', 'removed', 'added'] as const;

/** The log of the payments or procurements with these ids, in order. */
export async function logOf({ db, scope }: In, owner: Owner, ids: readonly string[]): Promise<LogRow[]> {
  const key = sql.ref(`${owner}_id`);
  const beside = BESIDE.map((column) =>
    owner === 'payment' ? sql.ref(column) : sql`NULL::jsonb AS ${sql.ref(column)}`,
  );
  const result =
    await sql<LogRow>`SELECT ${key} AS owner, at, by_person, agent, action, summary, comment, ${sql.join(beside)}
    FROM ${sql.table(`${owner}_log`)} WHERE ${whereOwner(owner, ids, scope)} ORDER BY ${key}, at, id`.execute(db);
  return result.rows;
}

/** Write one entry of an owner's log. */
export async function writeLog<A extends string>(
  { db, scope }: In,
  owner: Owner,
  [id, entry]: [string, LogEntry<A>],
): Promise<void> {
  const row = authoredRow(entry);
  await sql`INSERT INTO ${sql.table(`${owner}_log`)} (${sql.ref(`${owner}_id`)}, at, by_person, agent, action, summary, comment, workspace_id)
    VALUES (${id}, ${row.at}, ${row.by_person}, ${row.agent}, ${row.action}, ${row.summary}, ${row.comment}, ${scope})`.execute(
    db,
  );
}

/** Sorts after every day. */
const NO_DAY = '~';

/** A store of things each kept with the rows it owns: every one, or one by its id. */
export abstract class OwnerStore<Thing extends { readonly id?: string | null }> extends WorkspaceStore {
  /** Whose rows the store keeps, the word its errors name one by, and the actions of its log. */
  protected abstract readonly owner: {
    readonly key: Owner;
    readonly noun: string;
    readonly actions: readonly [string, ...string[]];
  };

  /** What is held of every one, for a reading of all. */
  protected abstract readonly held: HeldRecords<Thing>;

  /** Those kept with these ids. */
  protected abstract read(db: Db, ids: readonly string[]): Promise<Thing[]>;

  /**
   * Hold the one being saved until the transaction ends, then refuse the save when its log grew since it was opened.
   *
   * @throws ConflictError naming what changed since.
   */
  protected async unchanged(trx: Transaction<Database>, { id, seen }: Opened): Promise<void> {
    await heldForSave(this.in(trx), this.owner.key, { id });
    const log = (await logOf(this.in(trx), this.owner.key, [id])).map((e) => authoredOf(e, this.owner.actions));
    unchangedSince(log, seen, this.owner.noun);
  }

  /** Log the change inside the transaction and read the one changed back. */
  protected async logged<A extends string>(trx: Transaction<Database>, id: string, entry: LogEntry<A>): Promise<Thing> {
    await writeLog(this.in(trx), this.owner.key, [id, entry]);
    return this.kept(trx, id);
  }

  /** The one just changed inside the transaction, read back. */
  protected async kept(trx: Transaction<Database>, id: string): Promise<Thing> {
    const [kept] = await this.read(trx, [id]);
    if (kept === undefined) throw new RangeError(`no ${this.owner.noun} ${id}`);
    return kept;
  }

  /** The day one is listed by, the first day first and one with no day last. */
  protected abstract dayOf(thing: Thing): string | null;

  /** Every one kept, only those read that differ from what this server holds of them. */
  async all(): Promise<Thing[]> {
    const kept = await this.held.now(this.in(), async (ids) => {
      const read = await this.read(this.db, ids);
      return new Map(read.map((one) => [String(one.id), one]));
    });
    const placed = [...kept].map(([id, thing]) => ({ id, thing, day: this.dayOf(thing) ?? NO_DAY }));
    return placed.sort((a, b) => byText(a.day, b.day) || byText(a.id, b.id)).map(({ thing }) => thing);
  }

  /** The one with this id, or null. */
  async get(id: string): Promise<Thing | null> {
    return (await this.read(this.db, [id]))[0] ?? null;
  }
}
