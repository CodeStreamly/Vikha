// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The money endpoints over HTTP: the requests the page sends for receipts, rates and procurements, and how answers and refusals come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeServer, fee as feeCost, makePayment, makePaymentLogEntry } from '../fixtures.ts';
import { makeInvoice } from '../invoices.ts';
import type { CostChange } from '@vikha/domain';
import type { GanttCost, PaymentChange } from '../../../design-system/index.d.ts';
import { ConflictError } from '../../src/application/ports.ts';
import { httpPayments } from '../../src/infrastructure/httpPayments.ts';

const payment = makePayment({ id: 'PL 1/x', invoices: [makeInvoice({ id: 'A-1', number: 'A-1' })] });

void test('save posts the receipts, the length of the log the payment was opened with, and the change, to the payment by its id', async () => {
  const s = fakeServer(200, { payment: { ...payment, log: [] } });
  const saved = await httpPayments(s.fetchFn).save(payment, {
    action: 'receipt.add',
    by: 'dev-1',
    comment: 'c',
    summary: 's',
  });
  assert.deepEqual([saved.log, saved.invoices], [[], payment.invoices]);
  assert.deepEqual(s.calls, [
    `POST /api/payments/PL%201%2Fx {"payment":{"received":${JSON.stringify(payment.received)}},` +
      '"seen":0,"change":{"action":"receipt.add","by":"dev-1","comment":"c","summary":"s"}}',
  ]);
});

/** The payment's own terms changed, as its window sends them. */
const edited: PaymentChange = { action: 'payment.edit', by: 'dev-1', comment: 'annex 2', summary: 's' };

void test('AC1: a change of the payment posts its terms with what is left open of them, over the version it was opened at, and not its receipts', async () => {
  const s = fakeServer(200, { payment });
  const opened = makePayment({ log: [makePaymentLogEntry()] });
  await httpPayments(s.fetchFn).save(opened, edited);
  assert.deepEqual(s.calls, [
    `POST /api/payments/${opened.id} {"payment":{"project":"p1","title":"Launch","amount":${String(opened.amount)},` +
      '"amountWhy":null,"awaitedSince":null,"question":null,' +
      `"currency":"EUR","dueByContract":"${String(opened.dueByContract)}","termsDays":10},"seen":1,` +
      '"change":{"action":"payment.edit","by":"dev-1","comment":"annex 2","summary":"s"}}',
  ]);
});

/** What is posted when the window that assigns a payment, or makes this change, hands back this name to remember; null: none. */
async function assigned(
  formerName: string | null,
  action: PaymentChange['action'] = 'payment.assign',
): Promise<string> {
  const s = fakeServer(200, { payment });
  const next = { ...payment, formerName };
  await httpPayments(s.fetchFn).save(next, { ...edited, action });
  return s.calls.join('\n');
}

void test('AC6: an assignment asks to remember the name when its window does, and not when it does not', async () => {
  const plain = await assigned(null);
  assert.match(
    plain,
    /^POST \/api\/payments\/PL%201%2Fx \{"payment":\{.*\},"seen":0,"change":\{"action":"payment\.assign"/u,
  );
  assert.equal(await assigned('Unknown'), plain.replace('},"seen"', '},"remember":true,"seen"'));
});

void test('an edit of a payment that carries a name to remember asks for nothing to be remembered', async () => {
  assert.equal(await assigned('Unknown', 'payment.edit'), await assigned(null, 'payment.edit'));
});

void test('AC4: a restore posts the place of the line it goes back before, and none of the values', async () => {
  const s = fakeServer(200, { payment });
  const step = { amount: 800, step: 3 };
  await httpPayments(s.fetchFn).save({ ...payment, ...step }, { ...edited, action: 'payment.restore' });
  assert.deepEqual(s.calls, [
    'POST /api/payments/PL%201%2Fx {"step":3,"seen":0,' +
      '"change":{"action":"payment.restore","by":"dev-1","comment":"annex 2","summary":"s"}}',
  ]);
});

void test('#444 AC4: that the money has not come, or that taken back, posts the change alone', async () => {
  const s = fakeServer(200, { payment });
  const said = { by: 'dev-1', comment: '', summary: 's' };
  const next = { ...payment, notCome: { date: '2026-12-03', by: 'dev-1' } };
  await httpPayments(s.fetchFn).save(next, { action: 'payment.notCome', ...said });
  await httpPayments(s.fetchFn).save(payment, { action: 'payment.unsaid', ...said });
  const [notCome, unsaid] = ['payment.notCome', 'payment.unsaid'].map(
    (action) =>
      `POST /api/payments/PL%201%2Fx {"seen":0,"change":{"action":"${action}","by":"dev-1","comment":"","summary":"s"}}`,
  );
  assert.deepEqual(s.calls, [notCome, unsaid]);
});

void test('a payment opened with two entries in its log is saved as seen at 2', async () => {
  const s = fakeServer(200, { payment: { ...payment, log: [] } });
  const log = [makePaymentLogEntry(), makePaymentLogEntry('pm-1')];
  await httpPayments(s.fetchFn).save(makePayment({ log }), {
    action: 'receipt.add',
    by: 'dev-1',
    comment: 'c',
    summary: 's',
  });
  assert.match(s.calls[0] ?? '', /"seen":2,/u);
});

void test('a save refused as stale is a ConflictError naming what changed', async () => {
  const refused = httpPayments(fakeServer(409, { error: 'This payment changed since you opened it' }).fetchFn).save(
    payment,
    { action: 'receipt.add', by: 'dev-1', comment: 'c', summary: 's' },
  );
  await assert.rejects(refused, (error: unknown) => error instanceof ConflictError);
  await assert.rejects(refused, /This payment changed since you opened it/u);
});

void test("a refusal is the server's own words", async () => {
  await assert.rejects(
    httpPayments(fakeServer(422, { error: 'a comment is required' }).fetchFn).save(payment, {
      action: 'receipt.add',
      by: 'dev-1',
      comment: '',
      summary: 's',
    }),
    /a comment is required/,
  );
});

void test('the rate of a day: a number, or null when the NBU has none', async () => {
  const s = fakeServer(200, { rate: 1.0749 });
  assert.equal(await httpPayments(s.fetchFn).rate('2026-12-01', 'EUR'), 1.0749);
  assert.deepEqual(s.calls, ['GET /api/rates?date=2026-12-01&currency=EUR']);
  assert.equal(await httpPayments(fakeServer(200, { rate: null }).fetchFn).rate('2026-12-01', 'USDT'), null);
  await assert.rejects(
    httpPayments(fakeServer(502, { error: 'the NBU rates did not come' }).fetchFn).rate('2026-12-01', 'EUR'),
    /NBU/,
  );
});

const fee: GanttCost = feeCost();
const added: CostChange = { action: 'cost.add', by: 'dev-1', comment: 'Payments 2026', summary: 'Added 300 $' };

void test('keep posts the whole procurement and the change; the kept one comes back with its id', async () => {
  const s = fakeServer(200, { cost: { ...fee, id: 'CO-001' } });
  assert.equal((await httpPayments(s.fetchFn).keep(fee, added)).id, 'CO-001');
  assert.deepEqual(s.calls, [`POST /api/costs ${JSON.stringify({ cost: fee, change: added })}`]);
  await assert.rejects(
    httpPayments(fakeServer(422, { error: 'a fee is paid once' }).fetchFn).keep(fee, added),
    /a fee is paid once/,
  );
});
