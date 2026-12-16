// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The money endpoints over HTTP: the requests the page sends for receipts, rates and procurements, and how answers and refusals come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeServer, fee as feeCost } from '../fixtures.ts';
import type { CostChange, GanttPayment } from '@vikha/domain';
import type { GanttCost } from '../../../design-system/index.d.ts';
import { httpPayments } from '../../src/infrastructure/httpPayments.ts';

const payment: GanttPayment = {
  id: 'PL 1/x',
  project: 'acme',
  title: 'Launch',
  epic: null,
  task: null,
  amount: 1000,
  currency: 'EUR',
  dueByContract: '2026-12-28',
  termsDays: 10,
  invoices: [{ number: 'A-1', date: '2026-12-01', amount: 1000 }],
  received: [{ date: '2026-12-02', amount: 200, rate: 1.07, rateSource: 'nbu' }],
};

void test('save posts only the receipts and the change, to the payment by its id', async () => {
  const s = fakeServer(200, { payment: { ...payment, log: [] } });
  const saved = await httpPayments(s.fetchFn).save(payment, {
    action: 'receipt.add',
    by: 'dev-1',
    comment: 'c',
    summary: 's',
  });
  assert.deepEqual(saved.log, []);
  assert.deepEqual(s.calls, [
    'POST /api/payments/PL%201%2Fx {"payment":{"received":[{"date":"2026-12-02","amount":200,"rate":1.07,"rateSource":"nbu"}]},' +
      '"change":{"action":"receipt.add","by":"dev-1","comment":"c","summary":"s"}}',
  ]);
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
    httpPayments(fakeServer(502, { error: 'the NBU did not answer' }).fetchFn).rate('2026-12-01', 'EUR'),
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
