// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person says of late money on a real PostgreSQL: a line of the payment's log with no reason, over the version it
 * was opened at; and the rollback that stops while such a line is kept.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { makeLogEntry } from '../factories.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { COPY_WORKSPACE, newerThan, rollBack, runFile, withWorkspace } from './databases.ts';

/** The migration that lets the log say it. */
const MIGRATION = '20261223085946_payment_not_come.sql';

test('#444 AC4: that the money has not come, and that taken back, are kept with no reason; the payment stays', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    const lines = [
      makeLogEntry('payment.notCome'),
      makeLogEntry('payment.unsaid', { at: '2026-12-03T14:06' }),
    ] as const;
    await store.keepSaid({ id: 'PL-1', seen: 0 }, lines[0]);
    const saved = await store.keepSaid({ id: 'PL-1', seen: 1 }, lines[1]);
    assert.deepEqual([saved, await store.get('PL-1')], [{ ...storedPayment('PL-1'), log: [...lines] }, saved]);
    await assert.rejects(store.keepSaid({ id: 'PL-1', seen: 1 }, lines[0]), { name: 'ConflictError' });
  });
});

test('#444 AC4: the rollback stops while such a line is kept, and the line stays', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    await store.keepSaid({ id: 'PL-1', seen: 0 }, makeLogEntry('payment.notCome'));
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    await assert.rejects(rollBack(db, MIGRATION), {
      message: 'the payments log says of money that it has not come; keep this migration while any exists',
    });
    for (const file of newerThan(MIGRATION).reverse()) await runFile(db, join(MIGRATIONS, file));
    assert.deepEqual((await store.get('PL-1'))?.log, [makeLogEntry('payment.notCome')]);
  });
}, 120_000);
