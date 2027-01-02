// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migration history against the files: a version the database ran that no file holds stops the start before any
 * SQL runs, as Supabase's own runner does.
 */
import assert from 'node:assert/strict';
import { renameSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'kysely';
import { test } from 'vitest';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { migrate } from '../../src/infrastructure/database/migrating.ts';
import { folderWith } from '../migrationFolders.ts';
import { withDatabase } from './databases.ts';

test('a version in the history with no file stops the start, names it and runs no SQL', async () => {
  const folder = folderWith({
    '20260101000000_a.sql': 'CREATE TABLE a (x int);',
    '20260102000000_b.sql': 'CREATE TABLE b (x int);',
    '20260103000000_c.sql': 'CREATE TABLE c (x int);',
  });
  await withDatabase(async (url) => {
    const db = connect(url);
    await migrate(db, folder);
    await sql`update schema_migrations set applied_at = now() where version = '20260102000000_b'`.execute(db);
    renameSync(join(folder, '20260102000000_b.sql'), join(folder, '20260104000000_b.sql'));
    renameSync(join(folder, '20260103000000_c.sql'), join(folder, '20260105000000_c.sql'));
    const refused = migrate(db, folder);
    await assert.rejects(refused, {
      message:
        `The database's migration history has no file for 20260102000000_b, 20260103000000_c in ${folder}: a ` +
        'migration was renamed or removed, or this release is older than the database. Run the release that has ' +
        'them, or restore the dump made before the upgrade.',
    });
    const history = await sql<{ version: string }>`select version from schema_migrations order by 1`.execute(db);
    await db.destroy();
    assert.deepEqual(history.rows, [
      { version: '20260101000000_a' },
      { version: '20260102000000_b' },
      { version: '20260103000000_c' },
    ]);
  });
});

test('a copy back on an older release with the dump made before its upgrade starts and applies nothing', async () => {
  const older = {
    '20260101000000_a.sql': 'CREATE TABLE a (x int);',
    '20260102000000_b.sql': 'CREATE TABLE b (x int);',
  };
  await withDatabase(async (url) => {
    const db = connect(url);
    await migrate(db, folderWith(older));
    const restarted = await migrate(db, folderWith(older));
    await db.destroy();
    assert.deepEqual(restarted, []);
  });
});
