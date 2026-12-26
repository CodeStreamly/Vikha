// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pool of database connections, telling a database that is away for a moment from a query it refused.
 *
 * @remarks
 * PostgreSQL's codes: appendix A of its manual, class 57 (going down, crashed, not up yet). A connection that cannot be
 * opened or breaks has the system's code, and one that broke before the query has no code at all, only pg's words.
 */
import type { PostgresCursor, PostgresPool, PostgresPoolClient, PostgresQueryResult } from 'kysely';
import { StoreAwayError } from '../../application/ports.ts';

/** The codes of a database that is away: PostgreSQL's own, then the system's of a connection it did not answer or cut. */
const AWAY = new Set(['57P01', '57P02', '57P03', 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);

/** What pg says, with no code, of a connection that is gone. */
const GONE = /^Connection terminated|is not queryable$/u;

/** Whether the error says that the database is away. */
function isAway(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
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
 * This connection, its queries telling when the database is away.
 *
 * @remarks
 * One that told so is closed when it is given back: its socket may close a moment later, and the pool would hand it to
 * the next query meanwhile.
 */
function tellingClient(client: PostgresPoolClient): PostgresPoolClient {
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
      client.release(isLost || destroy);
    },
  };
}

/** This pool, its connections and their queries failing with {@link StoreAwayError} while the database is away. */
export function tellingAway(pool: PostgresPool): PostgresPool {
  return {
    options: pool.options,
    connect: async () => tellingClient(await given(pool.connect())),
    end: () => pool.end(),
  };
}
