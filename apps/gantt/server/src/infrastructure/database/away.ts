// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pool of database connections, telling a database that is away for a moment, or too busy to answer within the
 * limits its connections wait with (`connection.ts`), from a query it refused, and giving no connection that slept.
 *
 * @remarks
 * PostgreSQL's codes: appendix A of its manual. A connection that cannot be opened or breaks has the system's code, and
 * one that broke before the query, or was not given in time, has no code at all, only pg's words; a pooler with none to
 * spare is known by its own word.
 *
 * Nothing is kept of what a busy database gave up, nor of a transaction whose connection broke before it was asked to
 * keep it: a connection not given in time was asked nothing. So whoever asked may ask again, and only they do. Once the
 * database was asked to keep a transaction and no answer came, it may have been kept: that is told as an answer lost,
 * never as nothing kept. A transaction begun to read only has nothing to keep, however it ends.
 */
import { setTimeout } from 'node:timers/promises';
import type { PostgresCursor, PostgresPool, PostgresPoolClient, PostgresQueryResult } from 'kysely';
import { LostAnswerError, StoreAwayError } from '../../application/ports.ts';

/**
 * PostgreSQL's own codes of a connection it ended or did not open: it goes down, crashed, is not up yet, has none to
 * spare, or the connection stood idle inside a transaction for too long.
 */
const ITS_OWN = ['57P01', '57P02', '57P03', '53300', '25P03'];

/** The codes of a database that is away: its own, then the system's of a connection it did not answer or cut. */
const AWAY = new Set([...ITS_OWN, 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);

/** What a pooler begins with when as many are connected as it lets in. */
const FULL = '(EMAXCONN';

/** What pg says, with no code, of a connection that is gone, of one not given or not opened in time, and of no answer. */
const GONE =
  /^Connection terminated|is not queryable$|^timeout exceeded when trying to connect$|^timeout expired$|^Query read timeout$/u;

/** PostgreSQL's code of a lock not given in time. */
const NO_LOCK = '55P03';

/** PostgreSQL's code of a transaction it ended because it and another waited for each other. */
const WAITED_FOR_EACH_OTHER = '40P01';

/** The codes of a lock not given: in time, or to the one ended of two that waited for each other. */
const LOCK_REFUSED = new Set([NO_LOCK, WAITED_FOR_EACH_OTHER]);

/** The codes of a query given up over a connection that is as good as before: no lock, or over the time it may run. */
const BUSY = new Set([...LOCK_REFUSED, '57014']);

/** What a transaction is asked to be kept with. */
const KEEPING = 'commit';

/** What begins a transaction. */
const BEGINNING = /^(?:begin|start transaction)\b/u;

/** What the statement that begins a transaction ends with when it may change nothing (PostgreSQL 17, SET TRANSACTION). */
const ONLY_READS = ' read only';

/** How long a connection waits in the pool unused before it is closed, in milliseconds. */
export const IDLE_MS = 10_000;

/** How long a server that starts waits before each time it asks again, in milliseconds: sixteen seconds in all. */
const WAITS: readonly number[] = [250, 750, 1000, 2000, 4000, 8000];

/** Whether the error has a code of its own, and it is one of these. */
function isCoded(error: unknown, codes: ReadonlySet<string>): boolean {
  return error instanceof Error && 'code' in error && codes.has(String(error.code));
}

/** Whether the error says that the database gave a query up, its connection as good as before. */
function isBusy(error: unknown): boolean {
  return isCoded(error, BUSY);
}

/** Whether the error says that a transaction was not given a lock and is over, nothing of it kept. */
export function isLockRefused(error: unknown): boolean {
  return isCoded(error instanceof StoreAwayError ? error.cause : error, LOCK_REFUSED);
}

/** Whether the error says that the database is away or busy. */
function isAway(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  if (error instanceof StoreAwayError || error instanceof LostAnswerError) return true;
  if (error.message.startsWith(FULL) || isBusy(error)) return true;
  return 'code' in error && typeof error.code === 'string' ? AWAY.has(error.code) : GONE.test(error.message);
}

/** What the database gives; when it is away or busy, a {@link StoreAwayError} caused by what was said, any other error as it is. */
async function given<T>(asked: Promise<T>): Promise<T> {
  try {
    return await asked;
  } catch (error: unknown) {
    if (!isAway(error)) throw error;
    throw new StoreAwayError(`The database is ${isBusy(error) ? 'busy' : 'away'}: ${error.message}`, { cause: error });
  }
}

/**
 * What is asked, asked again after each of these waits while the database is away; only for what may be done twice.
 *
 * @remarks
 * Servers that start together may take every connection the database gives for a moment, and one that stopped for it
 * would only be started again.
 *
 * @throws what the database refused, at once; the last error when it is still away after the last wait.
 */
export async function onceThere<T>(ask: () => Promise<T>, waits: readonly number[] = WAITS): Promise<T> {
  const [wait, ...later] = waits;
  try {
    return await ask();
  } catch (error: unknown) {
    if (wait === undefined || !isAway(error)) throw error;
  }
  await setTimeout(wait);
  return onceThere(ask, later);
}

/**
 * What whoever asked this is told when the connection was lost under it: of a save, that it may have been kept; a
 * transaction that only reads has none.
 */
function lostUnder(sql: string, isReading: boolean, error: StoreAwayError): Error {
  const { cause } = error;
  if (sql !== KEEPING || isReading || !(cause instanceof Error)) return error;
  return new LostAnswerError(`The database did not say whether it kept the save: ${cause.message}`, { cause });
}

/**
 * This connection, its queries telling when the database is away or busy; `givenBack` is called just before it is given
 * back.
 *
 * @remarks
 * One that told the database is away is closed when it is given back: its socket may close a moment later, and the pool
 * would hand it to the next query meanwhile. Nothing more is asked over it: each later query is told the same at once,
 * where pg would let it wait behind the one that has no answer, and the taking back of a transaction asked by whoever
 * ran it would tell its own failure in place of the first. One of a busy database is kept: a new one would only be more
 * to do for it.
 */
function tellingClient(client: PostgresPoolClient, givenBack: () => void): PostgresPoolClient {
  let [lost, isReading]: [Error | null, boolean] = [null, false];
  const told = async <T>(sql: string, ask: () => Promise<T>): Promise<T> => {
    if (lost !== null) throw lost;
    if (BEGINNING.test(sql)) isReading = sql.endsWith(ONLY_READS);
    try {
      return await given(ask());
    } catch (error: unknown) {
      if (!(error instanceof StoreAwayError) || isBusy(error.cause)) throw error;
      lost = lostUnder(sql, isReading, error);
      throw lost;
    }
  };
  function query<R>(sql: string, parameters: readonly unknown[]): Promise<PostgresQueryResult<R>>;
  function query<R>(cursor: PostgresCursor<R>): PostgresCursor<R>;
  /** Ask the database, by a statement and its values; a cursor, which comes alone, is handed on as it is. */
  function query<R>(
    ...asked: [sql: string, parameters: readonly unknown[]] | [cursor: PostgresCursor<R>]
  ): Promise<PostgresQueryResult<R>> | PostgresCursor<R> {
    return asked.length === 2 ? told(asked[0], () => client.query<R>(...asked)) : client.query(...asked);
  }
  return {
    query,
    release: (destroy) => {
      givenBack();
      client.release(lost !== null || destroy);
    },
  };
}

/**
 * This pool, its connections and their queries failing with {@link StoreAwayError} while the database is away or busy, and
 * none of them one that slept; `now` is the clock in milliseconds.
 *
 * @remarks
 * The pool closes a connection left unused by a timer, and a machine that is paused between two requests runs none: when
 * it goes on, the connection is still there, while whoever was at its other end may have left long ago, and a query over
 * it would wait for an answer that never comes. So one that waited longer than the timer lets it is closed here.
 */
export function tellingAway(pool: PostgresPool, now: () => number = Date.now): PostgresPool {
  const unusedSince = new WeakMap<PostgresPoolClient, number>();
  const awake = async (): Promise<PostgresPoolClient> => {
    const client = await given(pool.connect());
    if (now() - (unusedSince.get(client) ?? now()) < IDLE_MS) return client;
    client.release(true);
    return awake();
  };
  return {
    options: pool.options,
    connect: async () => {
      const client = await awake();
      return tellingClient(client, () => unusedSince.set(client, now()));
    },
    end: () => pool.end(),
  };
}
