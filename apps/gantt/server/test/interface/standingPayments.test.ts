// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment added over HTTP, left open in part, taken out and put back (#564): what each save is answered, and what is
 * refused.
 *
 * @remarks
 * Called without a socket, Dana signed in (`test/signedIn.ts`), who is dev-1 of the plan.
 */
import assert from 'node:assert/strict';
import type { StandingAction } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { makeEmail } from '../factories.ts';
import { receiptChange, termsChange } from '../moneyServices.ts';
import { makePaymentSent, standingChange } from '../openPayments.ts';
import { asDana, type Send } from '../signedIn.ts';

/** The answer of a save: the payment with its history. */
const SAVED = z.object({
  payment: z.looseObject({ id: z.string(), log: z.array(z.record(z.string(), z.unknown())) }),
});

/** The refusal of a save. */
const REFUSED = z.object({ error: z.string() });

/** A change as the page sends it, in words of its own, which the server's replace. */
function told(action: StandingAction, comment = ''): object {
  return { ...standingChange(action, { comment }), summary: 'told by the page' };
}

/** Add this payment as Dana. */
function add(send: Send, over: Record<string, unknown> = {}): ReturnType<Send> {
  const payment = { ...makePaymentSent(), ...over };
  return send('/api/payments', 'POST', JSON.stringify({ payment, change: told('payment.add') }));
}

/** Send Dana's save on the payment of this id, over the version `seen`. */
function save(
  send: Send,
  id: string,
  body: { seen: number; change: object } & Record<string, unknown>,
): ReturnType<Send> {
  return send(`/api/payments/${id}`, 'POST', JSON.stringify(body));
}

/** Dana's page, with a payment she added on it. */
async function withAdded(): Promise<readonly [Send, string]> {
  const send = await asDana(makeEmail());
  const [, body] = await add(send);
  return [send, SAVED.parse(body).payment.id];
}

test('AC1: a payment added is answered with its id, who added it and when, whoever the page named', async () => {
  const [status, body] = await add(await asDana(makeEmail()));
  const { id, log, ...payment } = SAVED.parse(body).payment;
  const line = { at: '2026-12-03T20:15', by: 'dev-1', action: 'payment.add', comment: '' };
  assert.match(id, /^added-/u);
  assert.deepEqual(
    [status, payment['title'], payment['amount'], payment['dueByContract'], log],
    [
      200,
      'Second part',
      1200.5,
      '2027-01-15',
      [{ ...line, summary: 'Payment added: 1200.50 USD, date by contract 2027-01-15' }],
    ],
  );
});

test('AC2 AC3 AC4: what is not settled of it is answered as it was said', async () => {
  const send = await asDana(makeEmail());
  const [, waits] = await add(send, { amount: null, amountWhy: 'client', awaitedSince: '2026-11-20', question: null });
  const [, asked] = await add(send, { question: { on: 'the board decides' }, dueByContract: null });
  const [first, second] = [SAVED.parse(waits).payment, SAVED.parse(asked).payment];
  assert.deepEqual(
    [first['amount'], first['amountWhy'], first['awaitedSince'], second['question'], second['dueByContract']],
    [null, 'client', '2026-11-20', { on: 'the board decides', by: 'dev-1', at: '2026-12-03T20:15' }, null],
  );
});

test('AC7: a payment not valid is refused with why, and a malformed one whole', async () => {
  const send = await asDana(makeEmail());
  const answers = [
    await add(send, { title: '' }),
    await add(send, { amount: null }),
    await add(send, { amount: '5' }),
    await add(send, { received: [] }),
    await add(send, { project: null }),
    await add(send, { id: 'PL-1' }),
  ];
  assert.deepEqual(answers.slice(0, 2), [
    [422, { error: 'the payment needs a title (up to 500 characters)' }],
    [422, { error: 'say why there is no amount: it is not agreed yet, or the client works it out' }],
  ]);
  assert.deepEqual(
    answers.map(([status]) => status),
    [422, 422, 400, 400, 400, 400],
  );
});

test('AC4: a payment is put in question and answered through the route of its terms, the answer with no reason', async () => {
  const [send, id] = await withAdded();
  const question = { on: 'the board decides', by: 'somebody', at: '2020-01-01T00:00' };
  const [, asked] = await save(send, id, { payment: { question }, seen: 1, change: termsChange() });
  const answer = { ...termsChange(), comment: '' };
  const [status, body] = await save(send, id, { payment: { question: null }, seen: 2, change: answer });
  const said = { on: 'the board decides', by: 'dev-1', at: '2026-12-03T20:15' };
  const { log, ...payment } = SAVED.parse(body).payment;
  assert.deepEqual(
    [SAVED.parse(asked).payment['question'], status, payment['question'], log.at(-1)?.['before']],
    [said, 200, undefined, { question: said }],
  );
});

test('AC6: a payment is taken out with the reason the change gives, and put back', async () => {
  const [send, id] = await withAdded();
  const change = told('payment.out', 'the client stopped');
  const [status, out] = await save(send, id, { payment: { out: { kind: 'wontCome' } }, seen: 1, change });
  const [again, back] = await save(send, id, { seen: 2, change: told('payment.back') });
  const taken = { kind: 'wontCome', comment: 'the client stopped', by: 'dev-1', at: '2026-12-03T20:15' };
  const { log, ...payment } = SAVED.parse(back).payment;
  assert.deepEqual([status, SAVED.parse(out).payment['out']], [200, taken]);
  assert.deepEqual([again, payment['out'], log.at(-1)?.['before']], [200, undefined, { out: taken, step: 2 }]);
});

test('AC6 AC7: a payment is not taken out over money received, with no reason, in no known way or over a newer version', async () => {
  const [send, id] = await withAdded();
  const change = told('payment.out', 'twice');
  const [out, back] = [{ payment: { out: { kind: 'mistake' } }, seen: 1, change }, told('payment.back')];
  const answers = [
    await save(send, 'PL-1', { ...out, seen: 0 }),
    await save(send, id, { ...out, change: told('payment.out') }),
    await save(send, id, { ...out, payment: { out: { kind: 'lost' } } }),
    await save(send, id, { ...out, payment: {} }),
    await save(send, id, { ...out, seen: 0 }),
    await save(send, id, { seen: 1, change: back }),
    await save(send, 'PL-404', out),
  ];
  assert.deepEqual(
    answers.map(([status]) => status),
    [422, 422, 400, 400, 409, 422, 404],
  );
  assert.match(REFUSED.parse(answers[0]?.[1]).error, /^Money was received on this payment/u);
});

test('AC6: money, terms and a debt wait until a payment taken out is put back', async () => {
  const [send, id] = await withAdded();
  const change = told('payment.out', 'twice');
  await save(send, id, { payment: { out: { kind: 'mistake' } }, seen: 1, change });
  const received = [{ date: '2026-12-02', amount: 5 }];
  const answers = [
    await save(send, id, { payment: { title: 'x' }, seen: 2, change: termsChange() }),
    await save(send, id, { payment: { received }, seen: 2, change: receiptChange('receipt.add') }),
  ];
  const refused = [422, { error: 'The payment is taken out: put it back first.' }];
  assert.deepEqual(answers, [refused, refused]);
});
