// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What every store shares: the workspace its queries name, how a write in none is refused, and a store's own base. */
import { decimal, type Money } from '@vikha/domain';
import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import type { Opened } from '../../application/ports.ts';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import type { Database } from './schema.ts';

/** A query over the database or a transaction. */
export type Db = Kysely<Database> | Transaction<Database>;

/** The ids of what a query finds, once this one made of it ran in the transaction. */
export function idsBy(
  made: (found: RawBuilder<unknown>) => RawBuilder<{ readonly id: string }>,
): (trx: Transaction<Database>, found: RawBuilder<unknown>) => Promise<string[]> {
  return async (trx, found) => (await made(found).execute(trx)).rows.map(({ id }) => id);
}

/**
 * The workspace a store reads and writes in: every query names it, so no row of another workspace is read or changed.
 *
 * @remarks
 * In a copy that holds no workspace it is null: a read finds nothing and a write is refused (`changingKept`, or
 * `withinWorkspace` where the workspace is not held first), since every row names its workspace.
 *
 * @security every store's query - its rows are only those of this workspace
 */
export type Scope = RawBuilder<string>;

/** A workspace's id as the database makes them: a UUID, any case. */
const WORKSPACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** Whether the text can be a workspace's id, so a query may cast it: one sent by a browser may be anything. */
export function isWorkspaceId(text: string): boolean {
  return WORKSPACE_ID.test(text);
}

/** The workspace with this id; none (a copy that holds no workspace) for null. */
export function scopeFor(id: string | null): Scope {
  return sql<string>`${id}::uuid`;
}

/** Whether the database refused a row for naming no workspace, or one that is gone: every workspace table names its own. */
function namesNoWorkspace(error: unknown): boolean {
  if (!(error instanceof Error && 'code' in error)) return false;
  if (error.code === '23502') return 'column' in error && error.column === 'workspace_id';
  return error.code === '23503' && 'constraint' in error && String(error.constraint).endsWith('_workspace_id_fkey');
}

/**
 * What the write answers, refused with a readable reason when it named no workspace, as in a copy that holds none, or one deleted meanwhile.
 *
 * @throws RefusedError saying so, when the database refused a row with no workspace or a gone one; any other error as it came.
 */
export async function withinWorkspace<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error: unknown) {
    if (namesNoWorkspace(error)) throw new RefusedError(NO_WORKSPACE, { cause: error });
    throw error;
  }
}

/** A query in a workspace: the database or a transaction, and the workspace. */
export interface In {
  readonly db: Db;
  readonly scope: Scope;
}

/**
 * Hold the record a save opened until its transaction ends: another save of it waits, and then sees what this one wrote.
 *
 * @remarks
 * The locks are PostgreSQL's transaction-level advisory locks, so a new record is held too, which has no row to lock yet:
 * on the kind and the id, then on the kind, the workspace and the id. The servers of 0.24.1, which run beside this one
 * while it takes their place, take the first for a payment and a procurement and the second for a person's card.
 */
export async function heldForSave({ db, scope }: In, kind: string, { id }: Pick<Opened, 'id'>): Promise<void> {
  const [older, own] = [sql`${id}`, sql`(${scope})::text || ${id}`].map(
    (held) => sql`pg_advisory_xact_lock(hashtext(${kind}), hashtext(${held}))`,
  );
  await sql`SELECT ${older}, ${own}`.execute(db);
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
