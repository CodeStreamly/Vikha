// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A migration that does not run stops the start under its own name, so the log says which one it was; a database away
 * for a moment stays told as away, for the start asks it again.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/database.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { StoreAwayError } from '../../src/application/ports.ts';
import { migrate } from '../../src/infrastructure/database/connection.ts';
import { folderWith } from '../migrationFolders.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** A folder of two migrations, the second of which the database fails with this. */
function migrating(failure: unknown): Promise<string[]> {
  const folder = folderWith({ '20260101000000_a.sql': 'select 1', '20260102000000_b.sql': 'select broken' });
  const { db } = scriptedDatabase((text) => {
    if (text === 'select broken') throw failure;
    return [];
  });
  return migrate(db, folder);
}

test('AC3: a migration the database refuses is named with what the database said', async () => {
  const refused = new Error('column "broken" does not exist');
  await assert.rejects(migrating(refused), {
    message: 'The migration 20260102000000_b did not run: column "broken" does not exist',
    cause: refused,
  });
});

test('a database away in the middle of a migration is told as away, so the start asks again', async () => {
  const away = new StoreAwayError('The database is away: Connection terminated');
  await assert.rejects(migrating(away), away);
});
