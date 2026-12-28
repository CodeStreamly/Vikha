// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An older migration taken back and made again on a test's database, together with every newer one: what the stores read
 * and write stands only on the newest schema.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Kysely } from 'kysely';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { newerThan, rollBack, runFile } from './databases.ts';

/** Make these migrations again, the oldest first. */
async function makeAll(db: Kysely<Database>, files: readonly string[]): Promise<void> {
  for (const file of files) await runFile(db, join(MIGRATIONS, file));
}

/** Make the migration in this file again, then every newer one. */
export async function makeAgain(db: Kysely<Database>, file: string): Promise<void> {
  await makeAll(db, [file, ...newerThan(file).toReversed()]);
}

/** The migration in this file is not taken back, for this reason, once every newer one was; those then stand again. */
export async function assertNoWayBack(db: Kysely<Database>, file: string, message: string): Promise<void> {
  for (const newer of newerThan(file)) await rollBack(db, newer);
  await assert.rejects(rollBack(db, file), { message });
  await makeAll(db, newerThan(file).toReversed());
}
