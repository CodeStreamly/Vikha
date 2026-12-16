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
import { sql, type Kysely, type Transaction } from 'kysely';
import { entryRow, type LogRow } from './rows.ts';
import type { Database } from './schema.ts';

/** A query over the database or a transaction. */
export type Db = Kysely<Database> | Transaction<Database>;

/** Who owns rows: a payment or a procurement. */
type Owner = 'payment' | 'cost';

/** Only the owner's rows when an id is given, else every owner's. */
function whereOwner(owner: Owner, id: string | null): ReturnType<typeof sql> {
  return id === null ? sql`TRUE` : sql`${sql.ref(`${owner}_id`)} = ${id}`;
}

/** A table of rows an owner holds, and the owner. */
interface Owned {
  readonly owner: Owner;
  readonly table: keyof Database;
}

/** The rows of one owned table an owner holds (every owner's when the id is null), by owner and position. */
export async function ownedRows<Row>(db: Db, { owner, table }: Owned, id: string | null): Promise<Row[]> {
  const key = sql.ref(`${owner}_id`);
  const result = await sql<Row>`SELECT * FROM ${sql.table(table)} WHERE ${whereOwner(owner, id)}
    ORDER BY ${key}, position`.execute(db);
  return result.rows;
}

/** The owners' table, the column it is read in order of, and who they are. */
interface Owners {
  readonly owner: Owner;
  readonly table: 'payments' | 'costs';
  readonly order: string;
}

/** The owners themselves (every one, or the one with this id) in their table's order and then by id, and their log. */
export async function ownersWithLog<Row>(db: Db, of: Owners, id: string | null): Promise<[Row[], LogRow[]]> {
  const only = id === null ? sql`TRUE` : sql`id = ${id}`;
  const query = sql<Row>`SELECT * FROM ${sql.table(of.table)} WHERE ${only} ORDER BY ${sql.ref(of.order)}, id`;
  const rows = (await query.execute(db)).rows;
  return [rows, await logOf(db, of.owner, id)];
}

/** The log of every payment or procurement, or of the one with this id, in order. */
export async function logOf(db: Db, owner: Owner, id: string | null): Promise<LogRow[]> {
  const key = sql.ref(`${owner}_id`);
  const result = await sql<LogRow>`SELECT ${key} AS owner, at, by_person, action, summary, comment
    FROM ${sql.table(`${owner}_log`)} WHERE ${whereOwner(owner, id)} ORDER BY ${key}, at, id`.execute(db);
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

/** Write one entry of an owner's log. */
export async function writeLog<A extends string>(
  db: Db,
  owner: Owner,
  [id, entry]: [string, LogEntry<A>],
): Promise<void> {
  const row = entryRow(entry);
  await sql`INSERT INTO ${sql.table(`${owner}_log`)} (${sql.ref(`${owner}_id`)}, at, by_person, action, summary, comment)
    VALUES (${id}, ${row.at}, ${row.by_person}, ${row.action}, ${row.summary}, ${row.comment})`.execute(db);
}

/** A store of things each kept with the rows it owns: every one, or one by its id. */
export abstract class OwnerStore<Thing> extends DbStore {
  /** Whose rows the store keeps, and the word its errors name one by. */
  protected abstract readonly owner: { readonly key: Owner; readonly noun: string };

  /** Every one kept (the id null), or the one with this id. */
  protected abstract read(db: Db, id: string | null): Promise<Thing[]>;

  /** Log the change inside the transaction and read the one changed back. */
  protected async logged<A extends string>(trx: Transaction<Database>, id: string, entry: LogEntry<A>): Promise<Thing> {
    await writeLog(trx, this.owner.key, [id, entry]);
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
