// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pool of database connections, telling a database that is away for a moment from a query it refused, and giving no
 * connection that slept.
 *
 * @remarks
 * PostgreSQL's codes: appendix A of its manual, class 57 (going down, crashed, not up yet) and 53300 (no connection to
 * spare). A connection that cannot be opened or breaks has the system's code, and one that broke before the query has no
 * code at all, only pg's words; a pooler with none to spare is known by its own word.
 */
import { setTimeout } from 'node:timers/promises';
import type { PostgresCursor, PostgresPool, PostgresPoolClient, PostgresQueryResult } from 'kysely';
import { StoreAwayError } from '../../application/ports.ts';

/** PostgreSQL's own codes of a database that is away or full. */
const ITS_OWN = ['57P01', '57P02', '57P03', '53300'];

/** The codes of a database that is away: its own, then the system's of a connection it did not answer or cut. */
const AWAY = new Set([...ITS_OWN, 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);

/** What a pooler begins with when as many are connected as it lets in. */
const FULL = '(EMAXCONN';

/** What pg says, with no code, of a connection that is gone. */
const GONE = /^Connection terminated|is not queryable$/u;

/** How long a connection waits in the pool unused before it is closed, in milliseconds. */
export const IDLE_MS = 10_000;

/** How long a server that starts waits before each time it asks again, in milliseconds: sixteen seconds in all. */
const WAITS: readonly number[] = [250, 750, 1000, 2000, 4000, 8000];

/** Whether the error says that the database is away. */
function isAway(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  if (error instanceof StoreAwayError || error.message.startsWith(FULL)) return true;
  return 'code' in error && typeof error.code === 'string' ? AWAY.has(error.code) : GONE.test(error.message);
}

/** What the database gives; when it is away, a {@link StoreAwayError} caused by what was said, any other error as it is. */
async function given<T>(asked: Promise<T>): Promise<T> {
  try {
    return await asked;
  } catch (error: unknown) {
    if (isAway(error)) throw new StoreAwayError(`The database is away: ${error.message}`, { cause: error });
    throw error;
  }
}

/**
 * What is asked, asked again after each of these waits while the database is away.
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
 * This connection, its queries telling when the database is away; `givenBack` is called just before it is given back.
 *
 * @remarks
 * One that told so is closed when it is given back: its socket may close a moment later, and the pool would hand it to
 * the next query meanwhile.
 */
function tellingClient(client: PostgresPoolClient, givenBack: () => void): PostgresPoolClient {
  let isLost = false;
  const told = async <T>(asked: Promise<T>): Promise<T> => {
    try {
      return await given(asked);
    } catch (error: unknown) {
      isLost ||= error instanceof StoreAwayError;
      throw error;
    }
  };
  function query<R>(sql: string, parameters: readonly unknown[]): Promise<PostgresQueryResult<R>>;
  function query<R>(cursor: PostgresCursor<R>): PostgresCursor<R>;
  /** Ask the database, by a statement and its values; a cursor, which comes alone, is handed on as it is. */
  function query<R>(
    ...asked: [sql: string, parameters: readonly unknown[]] | [cursor: PostgresCursor<R>]
  ): Promise<PostgresQueryResult<R>> | PostgresCursor<R> {
    return asked.length === 2 ? told(client.query<R>(...asked)) : client.query(...asked);
  }
  return {
    query,
    release: (destroy) => {
      givenBack();
      client.release(isLost || destroy);
    },
  };
}

/**
 * This pool, its connections and their queries failing with {@link StoreAwayError} while the database is away, and none
 * of them one that slept; `now` is the clock in milliseconds.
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
