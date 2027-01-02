// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migrations of the Gantt's own database, applied as a server starts.
 *
 * @remarks
 * The schema is the SQL files in `apps/gantt/supabase/migrations/` (`<UTC moment>_<name>.sql`, made by the Supabase
 * CLI), applied in order under an advisory lock, each exactly once (`schema_migrations`), in one transaction.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { sql, type Kysely, type Transaction } from 'kysely';
import { StoreAwayError } from '../../application/ports.ts';
import { byText } from '../../domain/days.ts';
import { isLockRefused } from './away.ts';
import { connectToMigrate, MIGRATIONS } from './connection.ts';
import type { Database } from './schema.ts';

/** The advisory lock key: one migrator at a time. */
const LOCK = 727_001;

/** What a migrator waits with for its turn: another may apply a whole release first. */
const FOR_THE_TURN = "SET LOCAL lock_timeout = '30s'";

/**
 * What each file waits with: a few seconds for a table, whatever the file before it left, and no limit on a statement,
 * since one that fills a table is right to take long.
 */
const FOR_A_FILE = "SET LOCAL lock_timeout = '3s'; SET LOCAL statement_timeout = 0";

/**
 * How long a migrator that was not given a lock waits before each time it tries again, in milliseconds: counted apart
 * for its turn and for a table.
 */
const PAUSES: readonly number[] = [1000, 2000, 4000, 8000, 16_000, 32_000];

/**
 * How long a start tries for a table it is not given, in milliseconds: longer than whoever stands idle inside a
 * transaction may hold it (`connection.ts`), and within the two minutes an upgrade gives a new release to answer
 * (`deploy/upgrade.sh`).
 *
 * @remarks
 * The files before the refused one are applied again at each try, so a try takes as long as they do. The turn is no part
 * of it, neither its wait nor its tries: who waits for it holds up nobody, and another server may rightly take longer. So
 * a start beside another server may try for longer than this in all.
 */
const FOR_A_TABLE_MS = 110_000;

/** The turn to migrate, not given: another server has it. */
class NoTurnError extends Error {
  /** What a start that was never given its turn stops with. */
  constructor(cause: unknown) {
    super(
      'Another server is still applying the migrations, and did not end however often this one asked. ' +
        'Nothing was changed here. End nothing: start this one again when it is done.',
      { cause },
    );
  }
}

/** A lock a file needs, not given: somebody holds a table. */
class NoTableError extends Error {
  /** How long the try took once its turn was given, in milliseconds. */
  readonly took: number;

  /** What a start that was never given the table stops with. */
  constructor(cause: unknown, took: number) {
    super(
      'The migrations were not given a lock they need, however often they asked: something holds a table of the ' +
        'database. Nothing was changed. End what holds it, then start it again.',
      { cause },
    );
    this.took = took;
  }
}

/**
 * Refuse a history that holds a version no file in the folder has, before any SQL runs, as Supabase's own runner does.
 *
 * @throws Error naming each such version: a migration renamed or removed, or a release older than its database.
 */
function refuseLost(done: ReadonlySet<string>, files: readonly string[], folder: string): void {
  const present = new Set(files.map((name) => name.slice(0, -'.sql'.length)));
  const lost = [...done].filter((version) => !present.has(version));
  if (lost.length === 0) return;
  throw new Error(
    `The database's migration history has no file for ${lost.join(', ')} in ${folder}: a migration was renamed or ` +
      'removed, or this release is older than the database. Run the release that has them, or restore the dump ' +
      'made before the upgrade.',
  );
}

/** The versions the database ran, in order. */
async function ranIn(db: Kysely<Database>): Promise<string[]> {
  const rows = await db.selectFrom('schema_migrations').select('version').orderBy('version').execute();
  return rows.map(({ version }) => version);
}

/** The versions the database ran, read with nothing held; none where it keeps no history yet. */
async function ranBefore(db: Kysely<Database>): Promise<string[]> {
  const { rows } = await sql<{
    isThere: boolean;
  }>`SELECT to_regclass('schema_migrations') IS NOT NULL AS "isThere"`.execute(db);
  return rows[0]?.isThere === true ? await ranIn(db) : [];
}

/**
 * The versions of the folder that are not among those the database ran, in name order.
 *
 * @throws Error when it ran one the folder does not hold.
 */
function pendingIn(folder: string, ran: readonly string[]): string[] {
  const files = readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .sort(byText);
  const done = new Set(ran);
  refuseLost(done, files, folder);
  return files.map((name) => name.slice(0, -'.sql'.length)).filter((version) => !done.has(version));
}

/**
 * Wait for the turn of this server, which lasts until the transaction ends.
 *
 * @throws NoTurnError when another has it all the while.
 */
async function takeTurn(trx: Transaction<Database>): Promise<void> {
  await sql.raw(FOR_THE_TURN).execute(trx);
  try {
    await sql`SELECT pg_advisory_xact_lock(${LOCK})`.execute(trx);
  } catch (error: unknown) {
    throw isLockRefused(error) ? new NoTurnError(error) : error;
  }
}

/**
 * Run the SQL of the migration with this version.
 *
 * @throws StoreAwayError as it is, for the start asks again; any other error under the migration's name.
 */
async function runNamed(db: Kysely<Database>, version: string, text: string): Promise<void> {
  try {
    await sql.raw(text).execute(db);
  } catch (error: unknown) {
    if (!(error instanceof Error) || error instanceof StoreAwayError) throw error;
    throw new Error(`The migration ${version} did not run: ${error.message}`, { cause: error });
  }
}

/** Apply what is pending, in this transaction, which has the turn; the versions applied. */
async function applyPending(trx: Transaction<Database>, folder: string): Promise<string[]> {
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`.execute(trx);
  const pending = pendingIn(folder, await ranIn(trx));
  for (const version of pending) {
    await sql.raw(FOR_A_FILE).execute(trx);
    await runNamed(trx, version, readFileSync(join(folder, `${version}.sql`), 'utf8'));
    await trx.insertInto('schema_migrations').values({ version }).execute();
  }
  return pending;
}

/**
 * Apply what is pending in one transaction, once no other server does; the versions applied.
 *
 * @throws NoTurnError or NoTableError when it was not given a lock, and nothing is kept.
 */
async function tried(db: Kysely<Database>, folder: string): Promise<string[]> {
  let given = performance.now();
  try {
    return await db.transaction().execute(async (trx) => {
      await takeTurn(trx);
      given = performance.now();
      return applyPending(trx, folder);
    });
  } catch (error: unknown) {
    throw isLockRefused(error) ? new NoTableError(error, performance.now() - given) : error;
  }
}

/** What a start has left: the pauses before its next tries for the turn and for a table, and how long it may try for a table. */
interface Left {
  readonly turns: readonly number[];
  readonly tables: readonly number[];
  readonly forTable: number;
}

/**
 * Wait before another try after one that was not given a lock; what is left after the wait.
 *
 * @throws NoTurnError when no try for the turn is left; NoTableError when none for a table is, or one as long as the
 *   last would end too late; any other failure as it is.
 */
async function pausedAfter(error: unknown, left: Left): Promise<Left> {
  if (error instanceof NoTurnError) {
    const [pause, ...turns] = left.turns;
    if (pause === undefined) throw error;
    await setTimeout(pause);
    return { ...left, turns };
  }
  if (!(error instanceof NoTableError)) throw error;
  const [pause = Infinity, ...tables] = left.tables;
  const forTable = left.forTable - error.took - pause;
  if (error.took > forTable) throw error;
  await setTimeout(pause);
  return { ...left, tables, forTable };
}

/**
 * Apply every migration not applied yet, in name order, in one transaction; returns what was applied.
 *
 * @remarks
 * Where nothing is pending no lock is taken. A migration that waits for a table holds up everybody who asks for the
 * table after it, so it waits a few seconds only; then the whole transaction is taken back, which lets them go on, and
 * is tried again after each of these pauses, in milliseconds (PostgreSQL 17, Explicit Locking; `lock_timeout`).
 *
 * @throws Error when the database ran a version the folder does not hold, or a lock was not given however often it was
 *   asked for; one that names the migration that did not run, with what the database said. Nothing is then applied.
 */
export async function migrate(
  db: Kysely<Database>,
  folder: string = MIGRATIONS,
  pauses: readonly number[] = PAUSES,
): Promise<string[]> {
  let left: Left = { turns: pauses, tables: pauses, forTable: FOR_A_TABLE_MS };
  while (pendingIn(folder, await ranBefore(db)).length > 0) {
    try {
      return await tried(db, folder);
    } catch (error: unknown) {
      left = await pausedAfter(error, left);
    }
  }
  return [];
}

/**
 * Apply every migration not applied yet at the database of this URL, over connections of their own; returns what was
 * applied.
 *
 * @throws what {@link migrate} throws.
 */
export async function migrateAt(url: string, password: string | null): Promise<string[]> {
  const db = connectToMigrate(url, password);
  try {
    return await migrate(db);
  } finally {
    await db.destroy();
  }
}
