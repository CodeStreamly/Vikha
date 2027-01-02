// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Gantt's own database (the local Supabase's PostgreSQL): the connection, how long it is waited for, at most, so
 * that one request that is stuck never holds up the others for good, and where its migrations are (`migrating.ts`
 * applies them).
 *
 * @remarks
 * The data lives in the Supabase stack's volume, never in git.
 *
 * Neither pg nor PostgreSQL has a limit of waiting of its own. The numbers, each from what stands beside it:
 *
 * - A connection, ten seconds: with every one of the pool taken for that long, those asked next would only wait too.
 *   Whoever opens one waits five more at most, for the answer to the limits below.
 * - A lock, ten seconds for each: ten times the second after which PostgreSQL looks for two that wait for each other,
 *   which is so found first. A save asks for several, one after another, so a task's may outlive the thirty seconds the
 *   page gives it, which then says that it is not known whether it was kept.
 * - A statement, sixty seconds: no request asks for more than the rows of one workspace. It is half of the two minutes a
 *   hosted database may allow at most, so the limit met is this one, which is told in words.
 * - Idle inside a transaction, sixty seconds: the longest honest one packs the tasks of a tracker between two statements.
 *   PostgreSQL then ends the connection, and with it every lock it held.
 * - An answer, seventy seconds: the three above are kept by PostgreSQL, so they end nothing once it, or the network, says
 *   nothing more. A little over a statement's, so that whatever PostgreSQL can still tell is told by it; the connection
 *   is then closed. A migration's connection alone has no such limit (`migrating.ts`).
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg, { type ClientBase, type QueryConfig } from 'pg';
import { stamp, writeLine } from '../../common/jsonLines.ts';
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

/** The types read as text as they come: date, timestamp. */
const AS_TEXT = [pg.types.builtins.DATE, pg.types.builtins.TIMESTAMP];

/** Text as it came. */
function asText(value: string): string {
  return value;
}

/** How long whoever asks waits for a connection, in milliseconds. */
const CONNECTION_MS = 10_000;

/** How long a statement may stay without an answer, in milliseconds. */
const SILENT_MS = 70_000;

/** A statement with how long its answer may take, in milliseconds: pg takes it beside the text, its types do not say so. */
interface Hurried extends QueryConfig {
  readonly query_timeout: number;
}

/** What a session is told of the rest; five seconds are enough to answer it, for it asks nothing of any table. */
const OF_SESSION: Hurried = {
  text: "SET lock_timeout = '10s'; SET statement_timeout = '60s'; SET idle_in_transaction_session_timeout = '60s'",
  query_timeout: 5000,
};

/**
 * Tell a connection just opened its limits; the pool gives it to nobody before this is answered.
 *
 * @remarks
 * By statements, not by what a connection is opened with: whether a pooler hands that on is not promised. A pooler that
 * gives a whole session to one client clears it before the next one's (`DISCARD ALL`), so `pg_dump` and the queue of jobs
 * never meet these limits.
 */
function limited(opened: Pick<ClientBase, 'query'>): unknown {
  return opened.query(OF_SESSION);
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

/** What is done with a dropped connection, and how long a statement may stay without an answer (undefined: no limit). */
interface Waiting {
  readonly lost: Lost;
  readonly silentMs: number | undefined;
}

/**
 * The database of this connection string over a small pool.
 *
 * @remarks
 * Dates and timestamps are read as the text PostgreSQL sends, for every pool of this process: the server has no
 * other use of pg. The pool listens to a connection only while it is idle, and an error nobody listens to ends the
 * process, so the one in use is listened to here.
 */
function pooled(connectionString: string, { lost, silentMs }: Waiting): Kysely<Database> {
  for (const id of AS_TEXT) pg.types.setTypeParser(id, asText);
  const waits = { idleTimeoutMillis: IDLE_MS, connectionTimeoutMillis: CONNECTION_MS, query_timeout: silentMs };
  const pool = new pg.Pool({ connectionString, max: 4, ...waits, onConnect: limited });
  pool.on('error', lost);
  pool.on('acquire', (client) => client.on('error', lost));
  pool.on('release', (_error, client) => client.off('error', lost));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool: tellingAway(pool) }) });
}

/**
 * The database at this URL, over connections that wait no longer than their limits; the password, when
 * given, comes from a secret file, not the URL.
 */
export function connect(url: string, password: string | null = null, lost: Lost = logLost): Kysely<Database> {
  return pooled(databaseAt(url, password), { lost, silentMs: SILENT_MS });
}

/** The same database for its migrations alone: a statement of theirs is waited for as long as it takes. */
export function connectToMigrate(url: string, password: string | null): Kysely<Database> {
  return pooled(databaseAt(url, password), { lost: logLost, silentMs: undefined });
}

/** A timestamp's text to the minute, `2026-12-03T14:05`. */
export function minuteOf(stamp: string): string {
  return stamp.slice(0, 16).replace(' ', 'T');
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
      await setTimeout(1000);
    }
  }
}
