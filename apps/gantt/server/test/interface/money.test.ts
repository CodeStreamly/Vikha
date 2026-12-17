// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes that write money: receipts kept and logged, NBU rates, procurements and fees, and what is refused.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { ERROR, get, PLAN, server } from '../serving.ts';
import { makeFee } from '../support.ts';

/** Two receipts of a payment and the change that adds the second. */
const RECEIPT = JSON.stringify({
  payment: {
    received: [
      { date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' },
      { date: '2026-12-03', amount: 150, rate: 1.15, rateSource: 'nbu' },
    ],
  },
  seen: 0,
  change: { action: 'receipt.add', by: 'dev-1', comment: 'bank', summary: 'Received 150 EUR' },
});

/** A referral fee on a payment. */
const FEE = JSON.stringify({
  cost: makeFee(),
  change: { action: 'cost.add', by: 'dev-1', comment: 'Payments 2026', summary: 'Added 300 USD' },
});

/** A saved payment. */
const SAVED = z.object({
  payment: z.object({ received: z.array(z.object({ amount: z.number() })), log: z.array(z.unknown()) }),
});

test('money received is kept, logged and in the next plan', async () => {
  const [[status, body], [, next]] = await server(async (url) => [
    await get(`${url}/api/payments/PL-1`, { method: 'POST', body: RECEIPT }),
    await get(`${url}/api/plan`),
  ]);
  const { payment } = SAVED.parse(body);
  const { plan } = PLAN.parse(next);
  assert.equal(status, 200);
  assert.deepEqual(
    payment.received.map((r) => r.amount),
    [1000, 150],
  );
  assert.deepEqual(payment.log, [
    { at: '2026-12-03T20:15', by: 'dev-1', action: 'receipt.add', summary: 'Received 150 EUR', comment: 'bank' },
  ]);
  assert.equal(plan.paymentsAsOf, '2026-12-03T20:15');
  assert.equal(plan.payments.find((p) => p.id === 'PL-1')?.received.length, 2);
});

test('a second receipt saved on the payment as it was before the first is refused with 409 naming the first', async () => {
  const [first, second] = await server(async (url) => [
    await get(`${url}/api/payments/PL-1`, { method: 'POST', body: RECEIPT }),
    await get(`${url}/api/payments/PL-1`, { method: 'POST', body: RECEIPT }),
  ]);
  assert.deepEqual(
    [first[0], second],
    [
      200,
      [
        409,
        {
          error:
            'This payment changed since you opened it: 2026-12-03T20:15 dev-1 - Received 150 EUR. ' +
            'Reload the page and enter your change again.',
        },
      ],
    ],
  );
});

test('a procurement saved on the log it was opened with, after another change, is refused with 409', async () => {
  const [added, edited, stale] = await server(async (url) => {
    const post = (body: string): Promise<[number, Record<string, unknown>]> =>
      get(`${url}/api/costs`, { method: 'POST', body });
    const edit = (log: string, amount: number): string =>
      FEE.replace('"id":null', '"id":"CO-001"')
        .replace('"cost.add"', '"cost.edit"')
        .replace('"amount":300', `"amount":${String(amount)}`)
        .replace('"log":[]', `"log":${log}`);
    const first = await post(FEE);
    const log = JSON.stringify(z.object({ cost: z.object({ log: z.array(z.unknown()) }) }).parse(first[1]).cost.log);
    return [first, await post(edit(log, 350)), await post(edit(log, 400))];
  });
  assert.deepEqual([added[0], edited[0], stale[0]], [200, 200, 409]);
  assert.match(ERROR.parse(stale[1]).error, /^This procurement changed since you opened it: 2026-12-03T20:15 dev-1/u);
});

test('a receipt that cannot be kept says why', async () => {
  const answers = await server(async (url) => {
    const post = (id: string, body: string): Promise<[number, Record<string, unknown>]> =>
      get(`${url}/api/payments/${id}`, { method: 'POST', body });
    return [
      await post('PL-1', RECEIPT.replace('"by":"dev-1"', '"by":"nobody"')),
      await post('PL-1', '{"payment": {"received": "x"}, "change": {}}'),
      await post('PL-1', RECEIPT.replace('"seen":0', '"seen":-1')),
      await post('PL-404', RECEIPT),
      await post('PL-3', RECEIPT),
      await post('..%2F', RECEIPT),
    ];
  });
  assert.deepEqual(
    answers.map(([status]) => status),
    [422, 400, 400, 404, 404, 404],
  );
  const [refused, malformed] = answers.map(([, body]) => ERROR.parse(body).error);
  assert.match(refused ?? '', /not a person/u);
  assert.match(malformed ?? '', /not a receipt/u);
});

test('an NBU rate is crossed to dollars and kept', async () => {
  const rates = await server(async (url) => {
    const rate = async (currency: string): Promise<unknown> =>
      (await get(`${url}/api/rates?date=2026-12-01&currency=${currency}`))[1]['rate'];
    return [await rate('EUR'), await rate('EUR'), await rate('USD'), await rate('USDT')];
  });
  assert.deepEqual(rates, [1.15, 1.15, 1, null]);
});

test('NBU rate errors', async () => {
  const answers = await server(async (url) => {
    const rate = (query: string): Promise<[number, Record<string, unknown>]> => get(`${url}/api/rates?${query}`);
    return [
      await rate('date=2026-12-31&currency=EUR'),
      await rate('date=1-12&currency=eur'),
      await rate('date=2026-02-30&currency=EUR'),
      await rate('date=2025-12-01&currency=EUR'),
    ];
  });
  assert.deepEqual(
    answers.map(([status]) => status),
    [400, 400, 400, 502],
  );
  assert.match(ERROR.parse(answers[3]?.[1]).error, /NBU did not answer/u);
});

test('a fee is kept with its id and is in the next plan', async () => {
  const [[status, body], [, next]] = await server(async (url) => [
    await get(`${url}/api/costs`, { method: 'POST', body: FEE }),
    await get(`${url}/api/plan`),
  ]);
  const saved = z.object({ cost: z.object({ id: z.string(), payments: z.array(z.string()) }) }).parse(body).cost;
  assert.deepEqual([status, saved.id, saved.payments], [200, 'CO-001', ['PL-1']]);
  assert.deepEqual(
    PLAN.parse(next).plan.costs?.map((c) => c.id),
    ['CO-001'],
  );
});

test('a cost that cannot be kept says why', async () => {
  const [refused, malformed, unknown, empty] = await server(async (url) => {
    const post = (body?: string): Promise<[number, Record<string, unknown>]> =>
      get(`${url}/api/costs`, body === undefined ? { method: 'POST' } : { method: 'POST', body });
    const edit = FEE.replace('"id":null', '"id":"CO-404"').replace('"cost.add"', '"cost.edit"');
    return [
      await post(FEE.replace('"PL-1"', '"PL-404"')),
      await post('{"cost": {"kind": "x"}, "change": {}}'),
      await post(edit),
      await post(),
    ];
  });
  assert.equal(refused[0], 422);
  assert.match(ERROR.parse(refused[1]).error, /PL-404/u);
  assert.equal(malformed[0], 400);
  assert.match(ERROR.parse(malformed[1]).error, /not a procurement/u);
  assert.deepEqual([unknown[0], empty[0]], [404, 400]);
});
