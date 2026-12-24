// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The receipt a line of a payment's history changed, on a real PostgreSQL (#458): kept as it was and as it became, told
 * for the deletes and restores made before it was kept, in the currency of then; and the way back.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import type { ChangedReceipt } from '../../src/domain/stored.ts';
import { makeInvoicedReceipt, makeLogEntry, makeReceipt } from '../factories.ts';
import { importedDoc } from '../support.ts';
import { COPY_WORKSPACE, newerThan, rollBack, runFile, withWorkspace } from './databases.ts';

/** The migration that keeps the receipt on its line. */
const MIGRATION = '20261223101625_logged_receipts.sql';

/** The invoiced receipt as a delete kept it before the migration. */
function makeKeptReceipt(): Record<string, unknown> {
  return { day: '2026-12-03', amount: '150.50', invoice: 'A-1', rate: '1.0749', rate_source: 'nbu', rate_asked: false };
}

/** The terms of a payment in euros as a change of them keeps those before it. */
function makeKeptTerms(): Record<string, unknown> {
  const named = { project: 'app', title: 'Launch', due_by_contract: null, terms_days: 14 };
  return { ...named, amount: '1000.00', currency: 'EUR' };
}

/** The payments of the fixtures, imported. */
async function loaded(db: Kysely<Database>): Promise<DbPayments> {
  const store = new DbPayments(db, COPY_WORKSPACE);
  await store.load(importedDoc(), '2026-12-01T10:00');
  return store;
}

/** What each line of the first payment's history keeps of its receipt. */
async function receiptsOf(store: DbPayments): Promise<(ChangedReceipt | undefined)[]> {
  return ((await store.get('PL-1'))?.log ?? []).map((step) => step.receipt);
}

/** Write a delete as it was kept before the migration, at this minute, and its «Undo» a minute later when asked. */
async function writeOldDelete(db: Kysely<Database>, minute: number, isRestored: boolean): Promise<void> {
  const at = (later: number): string => `2026-12-03T14:${String(minute + later).padStart(2, '0')}`;
  await sql`insert into payment_log (payment_id, at, by_person, action, summary, comment, removed, workspace_id)
    values ('PL-1', ${at(0)}, 'dev-1', 'receipt.delete', 's', 'twice', ${JSON.stringify(makeKeptReceipt())}::jsonb,
            ${COPY_WORKSPACE})`.execute(db);
  if (!isRestored) return;
  await sql`insert into payment_log (payment_id, at, by_person, action, summary, comment, workspace_id)
    values ('PL-1', ${at(1)}, 'dev-1', 'receipt.restore', 's', '', ${COPY_WORKSPACE})`.execute(db);
}

test('#458: each step keeps the receipt it changed as it was and as it became, and it is read back', async () => {
  await withWorkspace(async (db) => {
    const store = await loaded(db);
    const [one, other] = [makeReceipt(), makeInvoicedReceipt()];
    const added = { before: null, after: one };
    const edited = { before: one, after: other };
    await store.keepReceipts({ id: 'PL-1', seen: 0 }, [one], {
      ...makeLogEntry('receipt.add', { comment: 'ok' }),
      receipt: added,
    });
    await store.keepReceipts({ id: 'PL-1', seen: 1 }, [other], {
      ...makeLogEntry('receipt.edit', { at: '2026-12-03T14:06', comment: 'ok' }),
      receipt: edited,
    });
    assert.deepEqual(await receiptsOf(store), [added, edited]);
  });
});

test('#458: a delete kept before and its «Undo» tell the receipt, in the currency the payment was in then', async () => {
  await withWorkspace(async (db) => {
    const store = await loaded(db);
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    await rollBack(db, MIGRATION);
    await writeOldDelete(db, 5, true);
    await writeOldDelete(db, 10, false);
    await sql`insert into payment_log (payment_id, at, by_person, action, summary, comment, terms_before, workspace_id)
      values ('PL-1', '2026-12-03T14:20', 'dev-1', 'payment.edit', 's', 'annex',
              ${JSON.stringify(makeKeptTerms())}::jsonb, ${COPY_WORKSPACE})`.execute(db);
    await sql`update payments set currency = 'USD' where id = 'PL-1'`.execute(db);
    await runFile(db, join(MIGRATIONS, MIGRATION));
    const receipt = makeInvoicedReceipt();
    const deleted = { before: receipt, after: null };
    assert.deepEqual(await receiptsOf(store), [deleted, { before: null, after: receipt }, deleted, undefined]);
  });
}, 120_000);

test('#458: the way back keeps what a delete removed, and stops while a step keeps a receipt added or changed', async () => {
  await withWorkspace(async (db) => {
    const store = await loaded(db);
    await store.keepReceipts({ id: 'PL-1', seen: 0 }, [], {
      ...makeLogEntry('receipt.delete', { comment: 'twice' }),
      receipt: { before: makeInvoicedReceipt(), after: null },
    });
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    await rollBack(db, MIGRATION);
    const { rows } = await sql<{ removed: unknown }>`select removed from payment_log`.execute(db);
    assert.deepEqual(rows, [{ removed: makeKeptReceipt() }]);
    await runFile(db, join(MIGRATIONS, MIGRATION));
    const step = makeLogEntry('receipt.add', { at: '2026-12-03T14:06', comment: 'ok' });
    const receipt = { before: null, after: makeReceipt() };
    await store.keepReceipts({ id: 'PL-1', seen: 1 }, [makeReceipt()], { ...step, receipt });
    await assert.rejects(rollBack(db, MIGRATION), {
      message: 'the payments log keeps receipts added or changed; keep this migration while any exists',
    });
    assert.deepEqual((await receiptsOf(store))[1], receipt);
  });
}, 120_000);
