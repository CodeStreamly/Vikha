// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the stores of payments, procurements and cards make of rows read together: each payment has its own rows alone,
 * and what says that a record changed, or that it is being saved, is asked of the record's own tables.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/`.
 */
import assert from 'node:assert/strict';
import { sql, type UnknownRow } from 'kysely';
import { test } from 'vitest';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { paymentsOf } from '../../src/infrastructure/database/paymentRows.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** The workspace asked about. */
const ACME = sql<string>`${'acme'}`;

/** The row of a payment of 100 dollars that stands and is in no question. */
function makePaymentRow(id: string): UnknownRow {
  return {
    ...{ id, project: 'acmewebsite', label: 'Acme', title: id, epic: null, task: null, trigger: 'after' },
    ...{ amount: '100', currency: 'USD', amount_why: null, awaited_since: null, due_by_contract: null, terms_days: 0 },
    ...{ question_on: null, question_by: null, question_at: null },
    ...{ out_kind: null, out_comment: null, out_by: null, out_at: null },
  };
}

/** The row of an invoice of this payment. */
function makeInvoiceRow(payment: string, number: string): UnknownRow {
  return { payment_id: payment, position: 0, number, day: '2026-12-01', amount: '100' };
}

/** The row of a line that tells how this payment came. */
function makeLogRow(owner: string, summary: string): UnknownRow {
  return {
    ...{ owner, at: '2026-12-01T10:00', by_person: 'pm-1', agent: null, action: 'payment.add', summary, comment: '' },
    ...{ terms_before: null, removed: null, added: null },
  };
}

test('of payments read together each has its own invoices and its own history', async () => {
  const tables: readonly (readonly [string, UnknownRow[]])[] = [
    ['"invoices"', [makeInvoiceRow('PL-1', 'INV-1'), makeInvoiceRow('PL-2', 'INV-2')]],
    ['"receipts"', []],
    ['"payment_log"', [makeLogRow('PL-1', 'First'), makeLogRow('PL-2', 'Second')]],
    ['"payments"', [makePaymentRow('PL-1'), makePaymentRow('PL-2')]],
  ];
  const { db } = scriptedDatabase((text) => tables.find(([table]) => text.includes(`FROM ${table}`))?.[1] ?? []);
  const read = await paymentsOf({ db, scope: ACME }, ['PL-1', 'PL-2']);
  assert.deepEqual(
    read.map(({ id, invoices, log }) => [id, invoices.map((one) => one.number), log.map((one) => one.summary)]),
    [
      ['PL-1', ['INV-1'], ['First']],
      ['PL-2', ['INV-2'], ['Second']],
    ],
  );
});

test('whether a procurement changed is asked of its payments and its history too', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  await new DbCosts(db, ACME).all();
  const tables = asked.map(({ text }) => [...text.matchAll(/FROM "(\w+)"/gu)].map(([, table]) => table));
  assert.deepEqual(tables, [['costs', 'cost_payments', 'cost_log']]);
});

test('a card being saved is held as a card, so nothing else saved under the same id waits for it', async () => {
  const { db, asked } = scriptedDatabase((text) => (text.includes('FROM workspaces') ? [{ id: 'acme' }] : []));
  const refused = new Error('nothing to keep');
  const saving = new DbCards(db, ACME).change({ id: 'dev-1', seen: 0 }, () => {
    throw refused;
  });
  await assert.rejects(saving, refused);
  const [workspace, card] = asked.map(({ values }) => values);
  assert.deepEqual([workspace, card], [['acme'], ['person_cards', 'dev-1', 'person_cards', 'acme', 'dev-1']]);
});
