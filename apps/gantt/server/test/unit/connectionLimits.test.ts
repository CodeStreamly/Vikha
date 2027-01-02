// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How long the pool of the database's connections waits, at most: for a connection, and, told to each new one before
 * anything is asked over it, for a lock, for a statement and inside a transaction that asks nothing.
 *
 * @remarks
 * The pool is the real one, and its connections open nothing. What PostgreSQL makes of the limits is in
 * `test/integration/connectionLimits.test.ts`.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import pg from 'pg';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { StoreAwayError } from '../../src/application/ports.ts';
import { connect } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';

/** How many connections the pool opens at most. */
const MOST = 4;

/** What every connection was asked, in order. */
let asked: unknown[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  vi.spyOn(pg.Client.prototype, 'connect').mockImplementation((opened) => {
    Reflect.apply(opened, undefined, [null]);
  });
  vi.spyOn(pg.Client.prototype, 'end').mockImplementation((ended) => {
    Reflect.apply(ended, undefined, [null]);
  });
  vi.spyOn(pg.Client.prototype, 'query').mockImplementation((text: unknown): unknown => {
    asked.push(text);
    return Promise.resolve({ command: 'SELECT', rowCount: 0, rows: [] });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Take every connection of the pool until what is given back is called. */
function takeAll(db: Kysely<Database>): () => void {
  const over = Promise.withResolvers<null>();
  for (let taken = 0; taken < MOST; taken += 1) void db.connection().execute(() => over.promise);
  return () => {
    over.resolve(null);
  };
}

test('one who waits ten seconds for a connection is told that the database is away, and not a moment before', async () => {
  const db = connect('postgresql://acme@127.0.0.1/acme');
  const letGo = takeAll(db);
  const told: unknown[] = [];
  const waiting = sql`SELECT 1`.execute(db).catch((error: unknown) => told.push(error));
  await vi.advanceTimersByTimeAsync(9_999);
  const before = told.length;
  await vi.advanceTimersByTimeAsync(1);
  const [error] = told;
  letGo();
  await waiting;
  assert.deepEqual([before, error instanceof StoreAwayError], [0, true]);
});

test('each new connection is told its limits once, before anything is asked over it', async () => {
  const db = connect('postgresql://acme@127.0.0.1/acme');
  await sql`SELECT 1`.execute(db);
  await sql`SELECT 2`.execute(db);
  await db.destroy();
  const limits =
    "SET lock_timeout = '10s'; SET statement_timeout = '60s'; SET idle_in_transaction_session_timeout = '60s'";
  assert.deepEqual(asked, [{ text: limits, query_timeout: 5000 }, 'SELECT 1', 'SELECT 2']);
});
