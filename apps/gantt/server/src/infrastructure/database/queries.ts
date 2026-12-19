// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the money stores share: the rows a payment or a procurement owns, in order, and its log.
 *
 * @remarks
 * A payment owns its invoices, receipts and log; a procurement its client payments and log. Each owned table has
 * the owner's id in one column and the row's place in `position`, so one query reads any of them.
 */
import { decimal, type LogEntry, type Money } from '@vikha/domain';
import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import type { Opened } from '../../application/ports.ts';
import { unchangedSince } from '../../domain/conflict.ts';
import { entryOf, entryRow, type LogRow } from './rows.ts';
import type { Database } from './schema.ts';

/** A query over the database or a transaction. */
export type Db = Kysely<Database> | Transaction<Database>;

/** Who owns rows: a payment or a procurement. */
type Owner = 'payment' | 'cost';

/**
 * The workspace a store reads and writes in: every query names it, so no row of another workspace is read or changed.
 *
 * @remarks
 * Compared with `IS NOT DISTINCT FROM`, so a copy that holds no workspace yet reads the rows it wrote, which name
 * none until a workspace claims them; the column turns `NOT NULL` in a later stage of #244, and `=` with it.
 *
 * @security every store's query - its rows are only those of this workspace
 */
export type Scope = RawBuilder<string | null>;

/**
 * The workspace a row written now belongs to while a request names none: the copy's one workspace, null while it
 * holds none.
 *
 * @remarks
 * A copy holds one workspace until #245, which names each request's workspace in its place. A row written while the
 * copy holds none is filled when its workspace is made (`DbWorkspaces`).
 */
export const COPY_WORKSPACE: Scope = sql<string | null>`(SELECT id FROM workspaces ORDER BY created_at LIMIT 1)`;

/** The workspace with this id; none (the rows a copy wrote before it held a workspace) for null. */
export function scopeFor(id: string | null): Scope {
  return sql<string | null>`${id}::uuid`;
}

/** Only this workspace's rows of the owner, and only the owner's with this id when one is given. */
function whereOwner(owner: Owner, id: string | null, scope: Scope): ReturnType<typeof sql> {
  const one = id === null ? sql`TRUE` : sql`${sql.ref(`${owner}_id`)} = ${id}`;
  return sql`workspace_id IS NOT DISTINCT FROM ${scope} AND ${one}`;
}

/** A table of rows an owner holds, and the owner. */
interface Owned {
  readonly owner: Owner;
  readonly table: keyof Database;
}

/** A query in a workspace: the database or a transaction, and the workspace. */
export interface In {
  readonly db: Db;
  readonly scope: Scope;
}

/** The rows of one owned table an owner holds (every owner's when the id is null), by owner and position. */
export async function ownedRows<Row>({ db, scope }: In, { owner, table }: Owned, id: string | null): Promise<Row[]> {
  const key = sql.ref(`${owner}_id`);
  const result = await sql<Row>`SELECT * FROM ${sql.table(table)} WHERE ${whereOwner(owner, id, scope)}
    ORDER BY ${key}, position`.execute(db);
  return result.rows;
}

/** The owners' table, the column it is read in order of, and who they are. */
interface Owners {
  readonly owner: Owner;
  readonly table: 'payments' | 'costs';
  readonly order: string;
  /** For a table that keeps deleted rows: whether to read the deleted ones, or the others. */
  readonly deleted?: boolean;
}

/** The owners themselves (every one, or the one with this id) in their table's order and then by id, and their log. */
export async function ownersWithLog<Row>(at: In, of: Owners, id: string | null): Promise<[Row[], LogRow[]]> {
  const only = id === null ? sql`TRUE` : sql`id = ${id}`;
  const kept = of.deleted === undefined ? sql`TRUE` : sql`deleted = ${of.deleted}`;
  const query = sql<Row>`SELECT * FROM ${sql.table(of.table)} WHERE workspace_id IS NOT DISTINCT FROM ${at.scope} AND ${only}
    AND ${kept} ORDER BY ${sql.ref(of.order)}, id`;
  const rows = (await query.execute(at.db)).rows;
  return [rows, await logOf(at, of.owner, id)];
}

/** The log of every payment or procurement, or of the one with this id, in order. */
export async function logOf({ db, scope }: In, owner: Owner, id: string | null): Promise<LogRow[]> {
  const key = sql.ref(`${owner}_id`);
  const result = await sql<LogRow>`SELECT ${key} AS owner, at, by_person, action, summary, comment
    FROM ${sql.table(`${owner}_log`)} WHERE ${whereOwner(owner, id, scope)} ORDER BY ${key}, at, id`.execute(db);
  return result.rows;
}

/** An amount's columns: the decimal and its currency. */
export function moneyColumns(amount: Money): { amount: string; currency: string } {
  return { amount: decimal(amount), currency: amount.currency };
}

/** A store over the database. */
export class DbStore {
  /** The database the store reads and writes. */
  protected readonly db: Kysely<Database>;

  /** The store over this database. */
  constructor(db: Kysely<Database>) {
    this.db = db;
  }
}

/** A store of one workspace's rows: every query it makes names the workspace. */
export class WorkspaceStore extends DbStore {
  /** The workspace whose rows the store reads and writes. */
  protected readonly scope: Scope;

  /** The store of this workspace's rows in this database. */
  constructor(db: Kysely<Database>, scope: Scope) {
    super(db);
    this.scope = scope;
  }

  /** A query over the database or this transaction, in the store's workspace. */
  protected in(db: Db = this.db): In {
    return { db, scope: this.scope };
  }
}

/** The tables whose rows a workspace claims when it is made: those written while the copy held none (#244). */
const CLAIMED_TABLES = [
  'settings',
  'finance',
  'payments',
  'invoices',
  'receipts',
  'payment_log',
  'costs',
  'cost_payments',
  'cost_log',
  'agent_key',
  'agent_clients',
  'agent_grants',
  'agent_codes',
  'agent_tokens',
] as const satisfies readonly (keyof Database)[];

/**
 * One statement that runs a part on each table, then its last part: the keys between the tables are checked once
 * every part is done.
 */
export function overTables(
  tables: readonly (keyof Database)[],
  part: (table: keyof Database) => RawBuilder<unknown>,
  last: RawBuilder<unknown>,
): RawBuilder<unknown> {
  const parts = tables.map((table) => sql`${sql.id(`over_${table}`)} AS (${part(table)})`);
  return sql`WITH ${sql.join(parts)} ${last}`;
}

/** Every row of the claimed tables that names no workspace given to this one, in one statement. */
export async function claimRows(db: Db, id: string): Promise<void> {
  const claim = (table: keyof Database): RawBuilder<unknown> =>
    sql`UPDATE ${sql.table(table)} SET workspace_id = ${id}::uuid WHERE workspace_id IS NULL`;
  await overTables(CLAIMED_TABLES, claim, sql`SELECT 1`).execute(db);
}

/** Write one entry of an owner's log. */
export async function writeLog<A extends string>(
  { db, scope }: In,
  owner: Owner,
  [id, entry]: [string, LogEntry<A>],
): Promise<void> {
  const row = entryRow(entry);
  await sql`INSERT INTO ${sql.table(`${owner}_log`)} (${sql.ref(`${owner}_id`)}, at, by_person, action, summary, comment, workspace_id)
    VALUES (${id}, ${row.at}, ${row.by_person}, ${row.action}, ${row.summary}, ${row.comment}, ${scope})`.execute(db);
}

/** A store of things each kept with the rows it owns: every one, or one by its id. */
export abstract class OwnerStore<Thing> extends WorkspaceStore {
  /** Whose rows the store keeps, the word its errors name one by, and the actions of its log. */
  protected abstract readonly owner: {
    readonly key: Owner;
    readonly noun: string;
    readonly actions: readonly [string, ...string[]];
  };

  /** Every one kept (the id null), or the one with this id. */
  protected abstract read(db: Db, id: string | null): Promise<Thing[]>;

  /**
   * Hold the one being saved until the transaction ends, then refuse the save when its log grew since it was opened.
   *
   * @remarks
   * The lock is PostgreSQL's transaction-level advisory lock on the owner and the id, so it holds a new one too, which
   * has no row to lock yet; two saves of one record take turns and the second sees the first's entry.
   *
   * @throws ConflictError naming what changed since.
   */
  protected async unchanged(trx: Transaction<Database>, { id, seen }: Opened): Promise<void> {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${this.owner.key}), hashtext(${id}))`.execute(trx);
    const log = (await logOf(this.in(trx), this.owner.key, id)).map((e) => entryOf(e, this.owner.actions));
    unchangedSince(log, seen, this.owner.noun);
  }

  /** Log the change inside the transaction and read the one changed back. */
  protected async logged<A extends string>(trx: Transaction<Database>, id: string, entry: LogEntry<A>): Promise<Thing> {
    await writeLog(this.in(trx), this.owner.key, [id, entry]);
    const [kept] = await this.read(trx, id);
    if (kept === undefined) throw new RangeError(`no ${this.owner.noun} ${id}`);
    return kept;
  }

  /** Every one kept. */
  all(): Promise<Thing[]> {
    return this.read(this.db, null);
  }

  /** The one with this id, or null. */
  async get(id: string): Promise<Thing | null> {
    return (await this.read(this.db, id))[0] ?? null;
  }
}
