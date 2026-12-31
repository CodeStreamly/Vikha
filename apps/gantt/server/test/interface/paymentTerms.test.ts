// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment's own terms changed over HTTP: kept, put back and refused, on the route that keeps its receipts.
 *
 * @remarks
 * Called without a socket, Dana signed in (`test/signedIn.ts`), who is dev-1 of the plan.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeEmail } from '../factories.ts';
import { termsChange } from '../moneyServices.ts';
import { asDana, type Send } from '../signedIn.ts';

/** The answer of a save: the payment's amount and its history. */
const SAVED = z.object({ payment: z.object({ amount: z.number(), log: z.array(z.record(z.string(), z.unknown())) }) });

/** Save the first payment with this body over version `seen`, sent as Dana. */
function save(send: Send, body: Record<string, unknown>): ReturnType<Send> {
  return send('/api/payments/PL-1', 'POST', JSON.stringify({ seen: 0, change: termsChange(), ...body }));
}

test('AC1, AC2: the changed payment is answered with its line, by the one signed in, in the server’s words', async () => {
  const [status, body] = await save(await asDana(makeEmail()), { payment: { amount: 900 } });
  const { amount, log } = SAVED.parse(body).payment;
  assert.deepEqual(
    [status, amount, log],
    [
      200,
      900,
      [
        {
          ...{ at: '2026-12-03T20:15', by: 'dev-1', action: 'payment.edit', comment: 'annex 2 signed' },
          summary: 'Payment changed: amount 1000.00 EUR → 900.00 EUR',
          before: {
            ...{ project: 'acmewebsite', title: 'Launch payment', amount: 1000, currency: 'EUR' },
            ...{ dueByContract: '2026-12-28', termsDays: 10, step: 0 },
            ...{ amountWhy: null, awaitedSince: null, question: null },
          },
        },
      ],
    ],
  );
});

test('AC3: terms that are not valid are refused with why, and a malformed save is refused whole', async () => {
  const send = await asDana(makeEmail());
  const answers = [
    await save(send, { payment: { dueByContract: '2026-02-30' } }),
    await save(send, { payment: { amount: '900' } }),
    await save(send, { payment: { received: [] } }),
    await save(send, { change: termsChange('payment.restore') }),
    await save(send, { payment: { amount: 900 }, change: { ...termsChange(), action: 'payment.delete' } }),
  ];
  assert.deepEqual(answers[0], [422, { error: '2026-02-30 is not a day of the calendar' }]);
  assert.deepEqual(
    answers.map(([status]) => status),
    [422, 400, 400, 400, 400],
  );
});

test('AC1: a payment off the chart is put in its place through the same route', async () => {
  const body = { payment: { termsDays: 14, dueByContract: null }, change: termsChange('payment.assign') };
  const [status, answer] = await save(await asDana(makeEmail()), body);
  assert.deepEqual([status, SAVED.parse(answer).payment.log[0]?.['action']], [200, 'payment.assign']);
});

test('AC4: a restore names the line, and the payment is answered as it was before it', async () => {
  const send = await asDana(makeEmail());
  await save(send, { payment: { amount: 900 } });
  const [status, body] = await save(send, { step: 0, seen: 1, change: termsChange('payment.restore') });
  const { amount, log } = SAVED.parse(body).payment;
  assert.deepEqual(
    [status, amount, log.map((step) => step['action'])],
    [200, 1000, ['payment.edit', 'payment.restore']],
  );
});

test('AC5: one without the right to edit money is refused the change and the restore', async () => {
  const send = await asDana(makeEmail('nadia'));
  const refused = [403, { error: 'You may not edit the money of this workspace' }];
  assert.deepEqual(
    [
      await save(send, { payment: { amount: 900 } }),
      await save(send, { step: 0, change: termsChange('payment.restore') }),
    ],
    [refused, refused],
  );
});

test('AC6: a change over a version somebody changed since is refused with 409, as for money received', async () => {
  const send = await asDana(makeEmail());
  await save(send, { payment: { amount: 900 } });
  const [status, body] = await save(send, { payment: { amount: 800 } });
  assert.equal(status, 409);
  assert.match(JSON.stringify(body), /This payment changed since you opened it: 2026-12-03T20:15 dev-1/u);
});
