// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every migration has its rollback and every rollback its migration: `supabase/rollbacks/<version>_<name>.sql` beside
 * `supabase/migrations/<version>_<name>.sql`, the SQL a forward migration that undoes it would carry.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';

/** The SQL files of a folder, in order. */
function sqlFiles(folder: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

test('every migration has its rollback, and no rollback is left without its migration', () => {
  assert.deepEqual(sqlFiles(join(dirname(MIGRATIONS), 'rollbacks')), sqlFiles(MIGRATIONS));
});
