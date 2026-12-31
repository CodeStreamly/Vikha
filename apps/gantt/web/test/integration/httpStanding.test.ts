// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment added, left open in part, taken out and put back (#564): what the page posts for each, and nothing of what
 * the server sets itself.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttPayment, PaymentChange } from '../../../design-system/index.d.ts';
import { httpPayments } from '../../src/infrastructure/httpPayments.ts';
import { fakeServer, makePayment, makePaymentLogEntry } from '../fixtures.ts';

/** The payment the page adds, as its window hands it over: no id, no days of its own, nothing received. */
function makeAdded(over: Partial<GanttPayment> = {}): GanttPayment {
  const agreed = { title: 'Second part', amount: 300, dueByContract: '2027-01-15' };
  return { ...makePayment({ ...agreed, termsDays: null, received: [] }), ...over };
}

/** A change by dev-1 with this reason. */
function makeChange(action: PaymentChange['action'], comment = ''): PaymentChange {
  return { action, by: 'dev-1', comment, summary: 's' };
}

/** The one request the page makes to save this. */
async function posted(payment: GanttPayment, change: PaymentChange): Promise<string> {
  const server = fakeServer(200, { payment: makePayment() });
  await httpPayments(server.fetchFn).save(payment, change);
  return server.calls.join('\n');
}

void test('AC1: a payment added posts what was agreed, with no id, version or days to pay', async () => {
  const open = '"amountWhy":null,"awaitedSince":null,"question":null';
  assert.equal(
    await posted(makeAdded(), makeChange('payment.add')),
    `POST /api/payments {"payment":{"project":"p1","title":"Second part","amount":300,${open},` +
      '"currency":"EUR","dueByContract":"2027-01-15"},' +
      '"change":{"action":"payment.add","by":"dev-1","comment":"","summary":"s"}}',
  );
});

void test('AC2 AC3 AC4: what is left open is posted as it was said, of a question its words alone', async () => {
  const question = { on: 'the board decides', by: 'pm-1', at: '2026-12-01T10:00' };
  const waits = { amount: null, amountWhy: 'client', awaitedSince: '2026-11-20', question } as const;
  const open = '"amount":null,"amountWhy":"client","awaitedSince":"2026-11-20","question":{"on":"the board decides"}';
  const sent = [
    await posted(makeAdded(waits), makeChange('payment.add')),
    await posted(makeAdded(waits), makeChange('payment.edit', 'annex 2')),
  ];
  assert.deepEqual(
    sent.map((request) => request.includes(open)),
    [true, true],
  );
});

void test('AC6: a payment taken out posts how, its reason being the change’s, and one put back the change alone', async () => {
  const payment = makePayment({ id: 'PL-1', out: { kind: 'mistake', comment: 'twice', by: 'dev-1', at: '' } });
  const said = '"by":"dev-1","comment":"twice","summary":"s"';
  assert.deepEqual(
    [
      await posted(payment, makeChange('payment.out', 'twice')),
      await posted({ ...payment, out: null }, makeChange('payment.back', 'twice')),
    ],
    [
      `POST /api/payments/PL-1 {"payment":{"out":{"kind":"mistake"}},"seen":0,"change":{"action":"payment.out",${said}}}`,
      `POST /api/payments/PL-1 {"seen":0,"change":{"action":"payment.back",${said}}}`,
    ],
  );
});

void test('AC4: a question brought back from the line that answered it names that line, which holds no place of its own', async () => {
  const question = { on: 'the board decides', by: 'pm-1', at: '2026-12-01T10:00' };
  const other = { ...question, at: '2026-11-01T10:00' };
  const worded = { ...question, on: 'the client decides' };
  const befores = [{ question: other }, { question }, { question: worded }, { question, step: 1 }, { question: other }];
  const answered = befores.map((before) => ({ ...makePaymentLogEntry(), before }));
  const payment = makePayment({ id: 'PL-1', log: [makePaymentLogEntry(), ...answered], question });
  assert.equal(
    await posted(payment, makeChange('payment.restore', 'not yet')),
    'POST /api/payments/PL-1 {"step":2,"seen":6,' +
      '"change":{"action":"payment.restore","by":"dev-1","comment":"not yet","summary":"s"}}',
  );
});
