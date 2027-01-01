// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Gantt's own database (the local Supabase's PostgreSQL): the connection and the migrations.
 *
 * @remarks
 * The schema is the SQL files in `apps/gantt/supabase/migrations/` (`<UTC moment>_<name>.sql`, made by the Supabase
 * CLI), applied in order at start under an advisory lock, each
 * exactly once (`schema_migrations`), in one transaction. The data lives in the Supabase stack's volume, never in git.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { StoreAwayError } from '../../application/ports.ts';
import { stamp, writeLine } from '../../common/jsonLines.ts';
import { byText } from '../../domain/days.ts';
import { IDLE_MS, tellingAway } from './away.ts';
import type { Database } from './schema.ts';

/**
 * The nearest `supabase/migrations` folder at or above `start`.
 *
 * @remarks
 * Found by walking up, not by a fixed relative path: the same code then finds it in the repository, in the image
 * (`/app/apps/gantt`) and in a copy of the server package a tool makes elsewhere (the mutation runner's). The path
 * it gives ends in a slash.
 *
 * @throws Error when no folder up to the file system's root holds `supabase/migrations`.
 */
export function migrationsAbove(start: string): string {
  for (let folder = start; ; folder = dirname(folder)) {
    const found = join(folder, 'supabase', 'migrations');
    if (existsSync(found)) return `${found}/`;
    if (dirname(folder) === folder) throw new Error(`No supabase/migrations folder above ${start}`);
  }
}

/** The migrations folder, where `supabase migration new --workdir apps/gantt` writes. */
export const MIGRATIONS = migrationsAbove(dirname(fileURLToPath(import.meta.url)));

/** The advisory lock key: one migrator at a time. */
const LOCK = 727_001;

/** The types read as text as they come: date, timestamp. */
const AS_TEXT = [pg.types.builtins.DATE, pg.types.builtins.TIMESTAMP];

/** Text as it came. */
function asText(value: string): string {
  return value;
}

/** What is done when the database drops a connection (a restart, a terminated backend). */
type Lost = (error: Error) => void;

/** A dropped connection as a warning line on stderr: whoever held it opens another. */
export function logLost(error: Error): void {
  writeLine(
    { time: stamp(), level: 'warning', message: `A database connection was lost: ${error.message}` },
    process.stderr,
  );
}

/**
 * The database's connection string: this URL, with the password a secret file gave when there is one.
 *
 * @remarks
 * The password goes into the string itself: pg lets the string's own fields override any given beside it, so a
 * password given beside a URL without one is lost.
 */
export function databaseAt(url: string, password: string | null): string {
  const target = new URL(url);
  if (password !== null) target.password = encodeURIComponent(password);
  return target.toString();
}

/**
 * The database at this URL, over a small pool; the password, when given, comes from a secret file, not the URL.
 *
 * @remarks
 * Dates and timestamps are read as the text PostgreSQL sends, for every pool of this process: the server has no
 * other use of pg. The pool listens to a connection only while it is idle, and an error nobody listens to ends the
 * process, so the one in use is listened to here.
 */
export function connect(url: string, password: string | null = null, lost: Lost = logLost): Kysely<Database> {
  for (const id of AS_TEXT) pg.types.setTypeParser(id, asText);
  const pool = new pg.Pool({ connectionString: databaseAt(url, password), max: 4, idleTimeoutMillis: IDLE_MS });
  pool.on('error', lost);
  pool.on('acquire', (client) => client.on('error', lost));
  pool.on('release', (_error, client) => client.off('error', lost));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool: tellingAway(pool) }) });
}

/** A timestamp's text to the minute, `2026-12-03T14:05`. */
export function minuteOf(stamp: string): string {
  return stamp.slice(0, 16).replace(' ', 'T');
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

/**
 * Apply every migration not applied yet, in name order, in one transaction; returns what was applied.
 *
 * @throws Error naming the migration that did not run, with what the database said; nothing is then applied.
 */
export async function migrate(db: Kysely<Database>, folder: string = MIGRATIONS): Promise<string[]> {
  return db.transaction().execute(async (trx) => {
    await sql`SELECT pg_advisory_xact_lock(${LOCK})`.execute(trx);
    await sql`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`.execute(trx);
    const done = new Set(
      (await trx.selectFrom('schema_migrations').select('version').orderBy('version').execute()).map((r) => r.version),
    );
    const applied: string[] = [];
    const files = readdirSync(folder)
      .filter((name) => name.endsWith('.sql'))
      .sort(byText);
    refuseLost(done, files, folder);
    for (const name of files) {
      const version = name.slice(0, -'.sql'.length);
      if (done.has(version)) continue;
      await runNamed(trx, version, readFileSync(join(folder, name), 'utf8'));
      await trx.insertInto('schema_migrations').values({ version }).execute();
      applied.push(version);
    }
    return applied;
  });
}

/**
 * Wait until the database answers, trying once a second.
 *
 * @throws the last error when it has not answered within the time given.
 */
export async function waitFor(db: Kysely<Database>, seconds = 60): Promise<void> {
  for (let left = seconds; ; left -= 1) {
    try {
      await sql`SELECT 1`.execute(db);
      return;
    } catch (error: unknown) {
      if (left <= 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}
