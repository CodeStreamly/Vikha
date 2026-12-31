// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changes told through PostgreSQL's own notifications: every write of what a page shows tells its workspace's id in its
 * own transaction, where the change gets its number too, and each server hears them on one connection of its own.
 *
 * @remarks
 * A server that was not told, or not yet, reads the number: it is of every change kept, whoever heard of it. The row
 * that holds it stays locked until the transaction ends (PostgreSQL 17, Explicit Locking), so a telling is the last
 * write of its transaction: whoever waits for the row then waits for nobody who waits for them.
 *
 * PostgreSQL delivers a notification only once its transaction commits, and never when it is rolled back. A connection
 * that listens is held for good, so it is not one of the pool's; behind a pooler it needs a session of its own. When it
 * is lost it is opened again. Everyone who hears is called each time it is opened, the first time too, since what was
 * told while nobody listened is lost.
 */
import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import pg from 'pg';
import type { ChangeFeed } from '../../application/ports.ts';
import { databaseAt, logLost } from './connection.ts';
import type { Database } from './schema.ts';

/** The channel the changes are told on. */
const CHANNEL = 'vikha_changes';

/** How long a lost connection waits before it is opened again, in milliseconds. */
const AGAIN_MS = 1000;

/** How long opening a connection may take, in milliseconds. */
const OPENING_MS = 10_000;

/** Where a change is told: the database or the transaction that makes it, and the workspace it is of. */
interface Telling {
  readonly db: Kysely<Database>;
  readonly scope: RawBuilder<string>;
}

/**
 * Give the next number to the change made in each workspace this query finds, and tell of it: in one statement.
 *
 * @remarks
 * The rows are taken in the order of the workspaces' ids, so two transactions that tell of several never wait for each
 * other. A workspace deleted in the transaction has no number any more, and is told of all the same.
 */
async function tellOf(db: Kysely<Database>, workspaces: RawBuilder<unknown>): Promise<void> {
  await sql`WITH told AS (${workspaces}), numbered AS (
      INSERT INTO workspace_changes (workspace_id, change_number)
        SELECT id, 1 FROM workspaces WHERE id IN (SELECT told.id FROM told) ORDER BY id
      ON CONFLICT (workspace_id)
        DO UPDATE SET change_number = workspace_changes.change_number + 1, updated_at = now())
    SELECT pg_notify(${CHANNEL}, told.id::text) FROM told`.execute(db);
}

/** Tell that something a page shows changed in the workspace; inside a transaction, once it commits. */
export function tellChanged({ db, scope }: Telling): Promise<void> {
  return tellOf(db, sql`SELECT ${scope} AS id`);
}

/** Tell that something a page shows changed in each of these workspaces, once this transaction commits. */
export function tellEach(db: Transaction<Database>, workspaces: readonly string[]): Promise<void> {
  return tellOf(db, sql`SELECT unnest(${[...workspaces]}::uuid[]) AS id`);
}

/**
 * Tell that the workspace's tasks were pulled again, or why they were not.
 *
 * @remarks
 * Nobody saved anything, so it is no change with a number: a pull that brought other tasks has one of its own
 * (`taskCopies.ts`), and most bring none, which is no reason to draw the plan again.
 */
export async function tellPulled({ db, scope }: Telling): Promise<void> {
  await sql`SELECT pg_notify(${CHANNEL}, (${scope})::text)`.execute(db);
}

/** The number of the last change made in the workspace; 0 while there was none. */
export async function lastChange({ db, scope }: Telling): Promise<number> {
  const row = await db
    .selectFrom('workspace_changes')
    .select(sql<number>`change_number::float8`.as('last'))
    .where('workspace_id', '=', scope)
    .executeTakeFirst();
  return row?.last ?? 0;
}

/** Write what a page shows of the workspace in one transaction that also tells it changed; what the write answers. */
export function changing<T>(at: Telling, write: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
  return at.db.transaction().execute(async (trx) => {
    const kept = await write(trx);
    await tellChanged({ db: trx, scope: at.scope });
    return kept;
  });
}

/** What listening needs of a connection to PostgreSQL. */
export interface Listener {
  on(event: 'notification', heard: (told: { payload?: string | undefined }) => void): unknown;
  on(event: 'error', lost: (error: Error) => void): unknown;
  on(event: 'end', ended: () => void): unknown;
  connect(): Promise<unknown>;
  query(text: string): Promise<unknown>;
  end(): Promise<void>;
}

/** A connection of its own to the database at this URL, not open yet; the password as `connect` takes it. */
export function listenerAt(url: string, password: string | null): Listener {
  const connectionString = databaseAt(url, password);
  return new pg.Client({ connectionString, keepAlive: true, connectionTimeoutMillis: OPENING_MS });
}

/** One who hears the changes of a workspace. */
interface Hearer {
  readonly workspace: string;
  readonly heard: () => void;
}

/** The changes told in the database, heard on one connection. */
export class DbChanges implements ChangeFeed {
  readonly #make: () => Listener;
  readonly #lost: (error: Error) => void;
  readonly #closing = new AbortController();
  readonly #hearers = new Set<Hearer>();
  #listener: Listener | null = null;
  #again: NodeJS.Timeout | undefined;

  /** Over connections made this way, none open until `open`; a lost one said to `lost`. */
  constructor(make: () => Listener, lost: (error: Error) => void = logLost) {
    this.#make = make;
    this.#lost = lost;
  }

  /** Aborted by `end`. */
  get closing(): AbortSignal {
    return this.#closing.signal;
  }

  /** Call `heard` at each change told in the workspace, until the function given back is called. */
  hear(workspace: string, heard: () => void): () => void {
    const hearer = { workspace, heard };
    this.#hearers.add(hearer);
    return () => {
      this.#hearers.delete(hearer);
    };
  }

  /**
   * Listen from now on, over a connection opened again whenever it is lost, and call everyone who hears for what was
   * told till then.
   *
   * @throws the database's error when it cannot be reached.
   */
  async open(): Promise<void> {
    const listener = this.#make();
    listener.on('error', this.#lost);
    listener.on('notification', ({ payload }) => {
      for (const { workspace, heard } of this.#hearers) if (workspace === payload) heard();
    });
    try {
      await listener.connect();
      await listener.query(`LISTEN ${CHANNEL}`);
    } catch (error: unknown) {
      await listener.end();
      throw error;
    }
    listener.on('end', () => {
      this.#openLater();
    });
    this.#listener = listener;
    if (this.closing.aborted) await listener.end();
    else for (const { heard } of this.#hearers) heard();
  }

  /** Whoever follows the changes stops, and a lost connection is not opened again: the server is about to close. */
  end(): void {
    this.#closing.abort();
    clearTimeout(this.#again);
  }

  /** End, and close the connection. */
  async close(): Promise<void> {
    this.end();
    await this.#listener?.end();
  }

  /** Open again in a while, and try again after that until it is. */
  #openLater(): void {
    this.#listener = null;
    if (this.closing.aborted) return;
    this.#again = setTimeout(() => {
      this.open().catch((error: unknown) => {
        this.#lost(new Error(`not opened again yet: ${String(error)}`));
        this.#openLater();
      });
    }, AGAIN_MS);
  }
}
