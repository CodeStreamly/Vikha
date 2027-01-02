// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The limits a connection of the server waits with, on a real PostgreSQL: it keeps them, a lock not given in time is told
 * as a busy database with the connection as good as before, and one that stands idle inside a transaction lets go.
 *
 * @remarks
 * The numbers are the unit test's (`test/unit/connectionLimits.test.ts`): here a session makes them short for itself.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { StoreAwayError } from '../../src/application/ports.ts';
import { connect } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { withDatabase } from './databases.ts';

/** Which connection of the server this is. */
async function backendOf(db: Kysely<Database>): Promise<number | undefined> {
  const { rows } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(db);
  return rows[0]?.pid;
}

/** Run the body over a new database that keeps one table, `held`; what a connection is lost with goes to `lost`. */
async function withHeld(body: (db: Kysely<Database>) => Promise<void>, lost?: (error: Error) => void): Promise<void> {
  await withDatabase(async (url) => {
    const db = connect(url, null, lost);
    await sql`CREATE TABLE held (x int)`.execute(db);
    await body(db);
    await db.destroy();
  });
}

test('every connection the server opens keeps its limits', async () => {
  await withHeld(async (db) => {
    const names = ['lock_timeout', 'statement_timeout', 'idle_in_transaction_session_timeout'];
    const { rows } = await sql<{ kept: string[] }>`SELECT array(SELECT current_setting(name)
      FROM unnest(${names}::text[]) WITH ORDINALITY AS asked (name, place) ORDER BY place) AS kept`.execute(db);
    assert.deepEqual(rows, [{ kept: ['10s', '1min', '1min'] }]);
  });
});

test('a lock not given in time is told as a busy database, and the connection is used again', async () => {
  await withHeld(async (db) => {
    await db.connection().execute(async (one) => {
      const before = await backendOf(one);
      await sql`SET lock_timeout = '50ms'`.execute(one);
      await db.transaction().execute(async (trx) => {
        await sql`LOCK TABLE held IN ACCESS EXCLUSIVE MODE`.execute(trx);
        await assert.rejects(sql`INSERT INTO held VALUES (1)`.execute(one), StoreAwayError);
      });
      await sql`INSERT INTO held VALUES (1)`.execute(one);
      assert.equal(await backendOf(one), before);
    });
  });
});

test('a transaction that stands idle for too long is ended, and what it held is free', async () => {
  const dropped = Promise.withResolvers<string>();
  await withHeld(
    async (db) => {
      const idle = db.transaction().execute(async (trx) => {
        await sql`SET LOCAL idle_in_transaction_session_timeout = '50ms'`.execute(trx);
        await sql`LOCK TABLE held IN ACCESS EXCLUSIVE MODE`.execute(trx);
        await dropped.promise;
        await sql`INSERT INTO held VALUES (1)`.execute(trx);
      });
      await assert.rejects(idle, StoreAwayError);
      const { rows } = await sql`SELECT x FROM held`.execute(db);
      assert.deepEqual(rows, []);
    },
    (error) => {
      dropped.resolve(error.message);
    },
  );
  assert.equal(await dropped.promise, 'terminating connection due to idle-in-transaction timeout');
});
