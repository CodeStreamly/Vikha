// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migrations of a server that starts while others use the database, on a real PostgreSQL: one that waits for a table
 * lets those who ask after it go on and is applied later, and a start with nothing pending waits for nobody.
 *
 * @remarks
 * What is asked in which order, and how often: `test/unit/migrating.test.ts`.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { migrate, migrateAt } from '../../src/infrastructure/database/migrating.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { folderWith } from '../migrationFolders.ts';
import { withDatabase } from './databases.ts';
import { untilWaiting } from './waiting.ts';

/** The first migration: a table others use. */
const FIRST = { '20260101000000_a.sql': 'CREATE TABLE a (x int)' };

/** Run the body over a new database with the first migration applied, and its folder. */
async function withFirst(body: (db: Kysely<Database>, folder: string) => Promise<void>): Promise<void> {
  const folder = folderWith(FIRST);
  await withDatabase(async (url) => {
    const db = connect(url);
    await migrate(db, folder);
    await body(db, folder);
    await db.destroy();
  });
}

test('a read asked for while a migration waits for the table is answered, and the migration is applied after', async () => {
  await withFirst(async (db, folder) => {
    writeFileSync(join(folder, '20260102000000_b.sql'), 'ALTER TABLE a ADD y int');
    const { migrating } = await db.transaction().execute(async (trx) => {
      await sql`SELECT x FROM a`.execute(trx);
      const started = migrate(db, folder);
      await untilWaiting(trx);
      const { rows } = await sql`SELECT x FROM a`.execute(db);
      assert.deepEqual(rows, []);
      return { migrating: started };
    });
    assert.deepEqual(await migrating, ['20260102000000_b']);
  });
});

test('a start with nothing pending does not wait for a server that applies its migrations', async () => {
  await withFirst(async (db, folder) => {
    await db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(727001)`.execute(trx);
      assert.deepEqual(await migrate(db, folder), []);
    });
  });
});

test('a file waits as short as any whatever the one before it set, and its statements may take long', async () => {
  await withFirst(async (db, folder) => {
    writeFileSync(
      join(folder, '20260102000000_b.sql'),
      "SET LOCAL lock_timeout = 30000; SET LOCAL statement_timeout = '1s'",
    );
    writeFileSync(
      join(folder, '20260103000000_c.sql'),
      "CREATE TABLE c AS SELECT current_setting('lock_timeout') AS lock, current_setting('statement_timeout') AS statement",
    );
    await migrate(db, folder);
    const { rows } = await sql`SELECT lock, statement FROM c`.execute(db);
    assert.deepEqual(rows, [{ lock: '3s', statement: '0' }]);
  });
});

test('a start applies every migration over connections of its own, and the next start none', async () => {
  await withDatabase(async (url) => {
    const applied = await migrateAt(url, null);
    assert.deepEqual([applied.length > 0, await migrateAt(url, null)], [true, []]);
  });
});
