// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whoever writes both the money settings and the payments takes the settings' table first, so of two that do it at once,
 * in one workspace or in two, neither waits for a table the other holds.
 *
 * @remarks
 * A file of payments holds both whole tables, whosever rows are in them (`DbPayments.load`), so the workspace's own row
 * puts no order between it and a delete in another workspace (PostgreSQL 17: LOCK, Explicit Locking).
 */
import assert from 'node:assert/strict';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import { deleteExample } from '../../src/infrastructure/database/exampleRows.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { wipeRows } from '../../src/infrastructure/database/workspaceWipe.ts';
import { makeEmail } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { importedDoc } from '../support.ts';

/** The workspace written in. */
const SCOPE = scopeFor('workspace-1');

/** The example's rows: one payment, no member. */
const GONE = { payments: ['PL-1'], members: [], recorded: { by: makeEmail(), reason: '^Set up$' } };

/** The money settings or the payments, named as a table that is locked or written. */
const TAKEN = /(?:LOCK TABLE|DELETE FROM|INSERT INTO|UPDATE) "?(finance|payments)\b/giu;

/** The two tables in the order a writing first takes each of them. */
async function takenBy(write: (db: Kysely<Database>) => Promise<unknown>): Promise<string[]> {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('AS statuses')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    return text.includes('FROM workspaces') ? [{ id: 'workspace-1' }] : [];
  });
  await write(db);
  const texts = asked.map(({ text }) => text).join('; ');
  return [...new Set(Array.from(texts.matchAll(TAKEN), ([, table = '']) => table))];
}

test.each<[string, (db: Kysely<Database>) => Promise<unknown>]>([
  ['a file of payments', (db) => new DbPayments(db, SCOPE).load(importedDoc(), '2026-12-01T10:00')],
  ['an example deleted', (db) => db.transaction().execute((trx) => deleteExample({ db: trx, scope: SCOPE }, GONE))],
  ['a workspace deleted', (db) => db.transaction().execute((trx) => wipeRows(trx, 'workspace-1'))],
])('%s takes the money settings before the payments', async (_what, write) => {
  assert.deepEqual(await takenBy(write), ['finance', 'payments']);
});
