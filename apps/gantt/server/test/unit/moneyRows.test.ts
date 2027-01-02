// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a record of money becomes in the rows it is kept in: everything a payment, a line of its history and a
 * procurement say is read back as it was written, and what they do not say is not made up.
 */
import assert from 'node:assert/strict';
import type { CostAction } from '@vikha/domain';
import { test } from 'vitest';
import { termsOf, type StoredCost, type StoredPayment, type StoredStep } from '../../src/domain/stored.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { writeStep } from '../../src/infrastructure/database/paymentLog.ts';
import { insertPayments, paymentsOf } from '../../src/infrastructure/database/paymentRows.ts';
import { inPortions } from '../../src/infrastructure/database/rows.ts';
import { makeInvoicedReceipt, makeLogEntry, makeReceipt, makeStoredFee, makeStoredTool } from '../factories.ts';
import { ACME, keepingDatabase } from '../keepingDatabase.ts';
import { makeOut, makeQuestion, makeUnpaid, NOT_AGREED } from '../openPayments.ts';

/** The line that adds a procurement. */
const BOUGHT = makeLogEntry<CostAction>('cost.add');

/** The payment written with its history and read back. */
async function writtenAndRead(payment: StoredPayment): Promise<StoredPayment[]> {
  const { db } = keepingDatabase();
  await db.transaction().execute((trx) => insertPayments([trx, ACME], [payment]));
  for (const step of payment.log) await writeStep({ db, scope: ACME }, payment.id, step);
  return paymentsOf({ db, scope: ACME }, [payment.id]);
}

test.each<[string, StoredPayment]>([
  ['that waits for its money', makeUnpaid({ log: [] })],
  ['with no invoice, of no project', makeUnpaid({ log: [], invoices: [], project: null, dueByContract: null })],
  ['whose amount nobody agreed yet', makeUnpaid({ log: [], amount: NOT_AGREED, invoices: [] })],
  ['in question', makeUnpaid({ log: [], question: makeQuestion() })],
  ['taken out', makeUnpaid({ log: [], out: makeOut() })],
  [
    'with money at a rate, at one asked for and at none',
    makeUnpaid({
      ...{ log: [], invoices: [], amount: NOT_AGREED },
      received: [
        makeInvoicedReceipt(),
        { date: '2026-12-04', amount: makeReceipt().amount, rate: null },
        { date: '2026-12-05', amount: makeReceipt().amount },
      ],
    }),
  ],
])('a payment %s is read back as it was written', async (_what, payment) => {
  assert.deepEqual(await writtenAndRead(payment), [payment]);
});

test.each<[string, StoredStep]>([
  ['that changed nothing of it', makeLogEntry('payment.notCome')],
  ['made by an agent', makeLogEntry('payment.notCome', { agent: 'Claude' })],
  ['with money added', { ...makeLogEntry('receipt.add'), receipt: { before: null, after: makeReceipt() } }],
  [
    'with money deleted',
    { ...makeLogEntry('receipt.delete'), receipt: { before: makeInvoicedReceipt(), after: null } },
  ],
  ['with its terms before', { ...makeLogEntry('payment.edit'), before: termsOf(makeUnpaid()) }],
  [
    'with its terms before, a question among them',
    { ...makeLogEntry('payment.edit'), before: termsOf(makeUnpaid({ question: makeQuestion() })) },
  ],
  ['with the question it answered', { ...makeLogEntry('payment.unsaid'), before: { question: makeQuestion() } }],
  ['with the taking out it undid', { ...makeLogEntry('payment.back'), before: { out: makeOut() } }],
])('a line of a payment’s history %s is read back as it was written', async (_what, step) => {
  const [read] = await writtenAndRead(makeUnpaid({ log: [step] }));
  assert.deepEqual(read?.log, [step]);
});

test('no payment writes nothing', async () => {
  const { db, asked } = keepingDatabase();
  await db.transaction().execute((trx) => insertPayments([trx, ACME], []));
  assert.deepEqual(asked, []);
});

test.each<[string, StoredCost]>([
  ['a monthly tool', makeStoredTool()],
  ['a fee paid for payments at a rate', makeStoredFee({ payments: ['PL-1', 'PL-5'] })],
  ['a fee paid for no payment', makeStoredFee({ payments: [] })],
  ['another cost under its category', makeStoredTool({ kind: 'overhead', category: 'office' })],
])('%s is read back as it was written', async (_what, cost) => {
  const kept = await new DbCosts(keepingDatabase().db, ACME).keep(cost, BOUGHT, 0);
  assert.deepEqual(kept, { ...cost, log: [BOUGHT] });
});

test('a procurement whose rate is not known is read back with none, never as a number', async () => {
  const kept = await new DbCosts(keepingDatabase().db, ACME).keep(makeStoredFee({ rate: null }), BOUGHT, 0);
  assert.equal(kept.rate, undefined);
});

test('a procurement given no id yet is kept under an empty one, never under another’s', async () => {
  const kept = await new DbCosts(keepingDatabase().db, ACME).keep(makeStoredTool({ id: null }), BOUGHT, 0);
  assert.equal(kept.id, '');
});

test('a procurement that is not there is neither deleted nor brought back, and no line says it was', async () => {
  const { db, asked } = keepingDatabase();
  const [costs, opened] = [new DbCosts(db, ACME), { id: 'CO-404', seen: 0 }];
  await assert.rejects(costs.remove(opened, BOUGHT), new RangeError('no procurement CO-404'));
  await assert.rejects(costs.restore(opened, BOUGHT), new RangeError('no deleted procurement CO-404'));
  assert.deepEqual(
    asked.filter(({ text }) => text.startsWith('INSERT')),
    [],
  );
});

test('the projects procurements are kept under are told without the one of no project', async () => {
  const costs = new DbCosts(keepingDatabase().db, ACME);
  await costs.keep(makeStoredTool(), BOUGHT, 0);
  await costs.keep(makeStoredFee(), BOUGHT, 1);
  assert.deepEqual(await costs.projectIds(), ['alpha']);
});

test('rows are written in their order, a thousand at a time, and none at all with no statement', async () => {
  const written: number[][] = [];
  const write = (some: number[]): Promise<number> => Promise.resolve(written.push(some));
  await inPortions([], write);
  await inPortions([...Array(2001).keys()], write);
  assert.deepEqual(
    written.map((some) => [some.length, some[0]]),
    [
      [1000, 0],
      [1000, 1000],
      [1, 2000],
    ],
  );
});
