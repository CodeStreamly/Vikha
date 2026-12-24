// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment's own terms on a real PostgreSQL: replaced with the line that keeps those before, in one go, over the
 * version they were opened at; the log's checks; and the rollback that stops while such a line is kept.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql } from 'kysely';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import type { TermsStep } from '../../src/application/ports.ts';
import { termsOf, type StoredTerms } from '../../src/domain/stored.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { makeLogEntry, makeReceipt } from '../factories.ts';
import { makeKnown, makeProjectStep } from '../projects.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { COPY_WORKSPACE, newerThan, rollBack, runFile, withWorkspace } from './databases.ts';

/** The migration that keeps the terms before a change. */
const MIGRATION = '20261222142436_payment_changes.sql';

/** The first payment moved to Lumen Works, renamed, in dollars, with no agreed date. */
const MOVED: StoredTerms = {
  ...{ project: 'lumenworks', title: 'Launch, part 1', amount: moneyOf(1200.5, 'USD') },
  ...{ dueByContract: null, termsDays: 14 },
};

/** The line of an edit of this payment, with its terms before it. */
function editOf(id: string): TermsStep {
  return { ...makeLogEntry('payment.edit', { comment: 'annex 2' }), before: termsOf(storedPayment(id)) };
}

test('AC1, AC2: new terms are kept with the line and the terms before it, the rest of the payment as it was', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    const others = [await store.get('PL-2'), await store.get('PL-3')];
    const saved = await store.keepTerms({ id: 'PL-1', seen: 0 }, MOVED, editOf('PL-1'));
    const { invoices, received } = storedPayment('PL-1');
    assert.deepEqual([termsOf(saved), saved.log], [MOVED, [editOf('PL-1')]]);
    assert.deepEqual(
      [saved.epic, saved.invoices.length, saved.received.length],
      ['AC-2', invoices.length, received.length],
    );
    assert.deepEqual([await store.get('PL-1'), await store.get('PL-2'), await store.get('PL-3')], [saved, ...others]);
  });
});

test('AC2: a payment that had no project and no date keeps that in its line, beside a receipt’s line that has none', async () => {
  const before = { ...termsOf(storedPayment('PL-3')), dueByContract: null };
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    await store.keepTerms({ id: 'PL-3', seen: 0 }, MOVED, { ...editOf('PL-3'), before });
    const received = makeLogEntry('receipt.add', { at: '2026-12-03T14:06', comment: 'ok' });
    const saved = await store.keepReceipts({ id: 'PL-3', seen: 1 }, [], received);
    assert.deepEqual(saved.log, [{ ...editOf('PL-3'), before }, received]);
  });
});

test('AC6: terms saved over an old version are refused and change nothing; so is a payment that is not there', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    await store.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], makeLogEntry('receipt.add', { comment: 'ok' }));
    await assert.rejects(store.keepTerms({ id: 'PL-1', seen: 0 }, MOVED, editOf('PL-1')), { name: 'ConflictError' });
    await assert.rejects(store.keepTerms({ id: 'PL-404', seen: 0 }, MOVED, editOf('PL-1')), /no payment PL-404/u);
    const kept = await store.get('PL-1');
    assert.deepEqual([kept?.amount, kept?.log.length], [moneyOf(1000, 'EUR'), 1]);
  });
});

test('AC6 of the projects: an assignment and the name remembered with it are kept together, or neither is', async () => {
  await withWorkspace(async (db) => {
    const [store, projects] = [new DbPayments(db, COPY_WORKSPACE), new DbProjects(db, COPY_WORKSPACE)];
    await store.load(importedDoc(), '2026-12-01T10:00');
    await projects.keep(() => [makeKnown()]);
    const [opened, kept] = [
      { id: 'PL-3', seen: 0 },
      { terms: MOVED, step: editOf('PL-3') },
    ];
    const refused = store.keepAssigned(opened, kept, () => {
      throw new RefusedError('taken');
    });
    await assert.rejects(refused, RefusedError);
    const untouched = [(await store.get('PL-3'))?.log, await projects.all()];
    const named = makeKnown({ formerNames: [{ name: 'Unknown', until: null }] });
    const step = makeProjectStep();
    const saved = await store.keepAssigned(opened, kept, () => ({ project: named, step }));
    const stale = store.keepAssigned(opened, kept, () => ({ project: makeKnown({ code: 'LATE' }), step }));
    await assert.rejects(stale, { name: 'ConflictError' });
    assert.deepEqual(untouched, [[], [makeKnown()]]);
    assert.deepEqual([saved.log.length, await projects.all()], [1, [{ ...named, log: [step] }]]);
  });
});

test('AC6 of the projects: a name the project has already leaves the projects as they are', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    const kept = { terms: MOVED, step: editOf('PL-3') };
    const saved = await store.keepAssigned({ id: 'PL-3', seen: 0 }, kept, () => null);
    assert.deepEqual([saved.project, await new DbProjects(db, COPY_WORKSPACE).all()], ['lumenworks', []]);
  });
});

test('AC4: the log takes no change of terms without those before it, nor a receipt’s line with them', async () => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(importedDoc(), '2026-12-01T10:00');
    const insert = (action: string, before: string | null): Promise<unknown> =>
      sql`INSERT INTO payment_log (payment_id, at, by_person, action, summary, comment, terms_before, workspace_id)
        VALUES ('PL-1', '2026-12-03T14:05', 'dev-1', ${action}, 's', 'c', ${before}::jsonb,
          (SELECT id FROM workspaces))`.execute(db);
    await assert.rejects(insert('payment.edit', null), /payment_log_terms_before_check/u);
    await assert.rejects(insert('receipt.add', '{}'), /payment_log_terms_before_check/u);
    await assert.rejects(insert('payment.delete', null), /payment_log_action_check/u);
  });
});

test('AC4: the rollback stops while a change of a payment is kept, and the line stays', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    await store.keepTerms({ id: 'PL-1', seen: 0 }, MOVED, editOf('PL-1'));
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    await assert.rejects(rollBack(db, MIGRATION), {
      message: 'the payments log holds changes of payments; keep this migration while any exists',
    });
    for (const file of newerThan(MIGRATION).reverse()) await runFile(db, join(MIGRATIONS, file));
    assert.deepEqual((await store.get('PL-1'))?.log, [editOf('PL-1')]);
  });
}, 120_000);
