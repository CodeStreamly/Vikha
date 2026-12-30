// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment changed over MCP (#815): a receipt mended, removed and brought back, the terms changed and put back, and
 * late money said not to have come, by the page's own rules, each line of its history signed as an agent's.
 *
 * @remarks
 * The workspace's key works over the fixtures' payments: the first is in euros, a receipt of 2 Dec 2026 recorded on it
 * before most tests, the fifth in dollars.
 */
import assert from 'node:assert/strict';
import { moneyOf } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { AGREED_BY_DEV, answeredIn, app, appAfter, asked, type Fetch } from '../agent.ts';
import { makeAgentReceipt, makeLogEntry, makeReceipt } from '../factories.ts';
import { danasClient } from '../grantPeople.ts';
import { renamingCopy, type Renaming } from '../projects.ts';
import { loadedPayments, storedPayment } from '../support.ts';
import { callerOf } from '../workingAgent.ts';

/** The receipt of 100 euros recorded first. */
const PAID = { date: '2026-12-02', amount: 100 };

/** The payment an answer holds, of it what these tests look at. */
const PAYMENT = z.object({
  payment: z.object({
    ...{ title: z.string(), amount: z.number(), termsDays: z.number(), dueByContract: z.string().nullable() },
    received: z.array(z.record(z.string(), z.unknown())),
    notCome: z.unknown().optional(),
    log: z.array(z.object({ action: z.string(), agent: z.string(), summary: z.string(), comment: z.string() })),
  }),
});

/** The payment a tool answers with. */
async function kept(...sent: Parameters<typeof asked>) {
  return (await answeredIn(PAYMENT, ...sent)).payment;
}

/** What the last line of the payment's history says: what was done, by which agent, in words and why. */
function lastOf({ log }: Awaited<ReturnType<typeof kept>>): unknown {
  const line = log.at(-1);
  return [line?.action, line?.agent, line?.summary, line?.comment];
}

test('AC2: an agent changes only what it names of a receipt, at the rate of the day it moves to', async () => {
  const fetch = await appAfter('record_receipt', makeAgentReceipt());
  const payment = await kept(fetch, 'change_receipt', { payment: 'PL-1', receipt: PAID, date: '2026-12-01' });
  assert.deepEqual(payment.received[0], { date: '2026-12-01', amount: 100, rate: 1.15, rateSource: 'nbu' });
  const summary = 'changed the receipt of 100 EUR on 2026-12-02';
  assert.deepEqual(lastOf(payment), ['receipt.edit', 'Agent', summary, 'agreed']);
});

test('AC2 AC3: a receipt an agent removed is brought back while nothing else changed, and only then', async () => {
  const fetch = await appAfter('record_receipt', makeAgentReceipt());
  const removed = await kept(fetch, 'remove_receipt', { payment: 'PL-1', receipt: PAID });
  const back = await kept(fetch, 'restore_receipt', { payment: 'PL-1' });
  assert.deepEqual(
    [removed.received.length, back.received.length, back.received.at(-1)],
    [1, 2, { ...PAID, rate: 1.15, rateSource: 'nbu' }],
  );
  assert.deepEqual(
    [lastOf(removed), lastOf(back)],
    [
      ['receipt.delete', 'Agent', 'removed the receipt of 100 EUR on 2026-12-02', 'agreed'],
      ['receipt.restore', 'Agent', 'brought back the receipt of 100 EUR on 2026-12-02', 'agreed'],
    ],
  );
  await asked(fetch, 'change_receipt', { payment: 'PL-1', receipt: PAID, amount: 90 });
  const again = await asked(fetch, 'restore_receipt', { payment: 'PL-1' });
  assert.equal(again, 'The last change of this payment removed no receipt');
});

test('AC2: a rate an agent names is kept as said, and a receipt moved from its invoice is on none', async () => {
  const fetch = await appAfter('record_receipt', makeAgentReceipt());
  const rated = await kept(fetch, 'change_receipt', { payment: 'PL-1', receipt: PAID, amount: 90, rate: 1.1 });
  await asked(fetch, 'record_receipt', makeAgentReceipt({ payment: 'PL-5', invoice: '7' }));
  const free = await kept(fetch, 'change_receipt', { payment: 'PL-5', receipt: PAID, invoice: null, rate: 2 });
  assert.deepEqual(
    [rated.received.at(-1), free.received.at(-1)],
    [
      { date: '2026-12-02', amount: 90, rate: 1.1, rateSource: 'manual' },
      { ...PAID, invoice: null },
    ],
  );
});

test('AC2: a receipt keeps its rate when another field changes, and one set by hand when its day does', async () => {
  const rated = makeReceipt({ amount: moneyOf(70, 'EUR'), rate: 1.2, rateSource: 'nbu' });
  const [payments, held] = [await loadedPayments(), storedPayment('PL-1')];
  payments.stored.set('PL-1', { ...held, received: [...held.received, rated] });
  const fetch = await app(undefined, {}, payments);
  const receipt = { date: '2026-12-02', amount: 70 };
  const amount = await kept(fetch, 'change_receipt', { payment: 'PL-1', receipt, amount: 80 });
  await kept(fetch, 'change_receipt', { payment: 'PL-1', receipt: { ...receipt, amount: 80 }, rate: 1.1 });
  const day = await kept(fetch, 'change_receipt', {
    ...{ payment: 'PL-1', receipt: { ...receipt, amount: 80 }, date: '2026-12-01' },
  });
  assert.deepEqual(
    [amount.received.at(-1), day.received[0]],
    [
      { date: '2026-12-02', amount: 80, rate: 1.2, rateSource: 'nbu' },
      { date: '2026-12-01', amount: 80, rate: 1.1, rateSource: 'manual' },
    ],
  );
});

test('AC2: of two receipts of one day and amount an agent changes the one whose invoice it names', async () => {
  const fetch = await app();
  await asked(fetch, 'record_receipt', makeAgentReceipt({ payment: 'PL-5' }));
  await asked(fetch, 'record_receipt', makeAgentReceipt({ payment: 'PL-5', invoice: '7' }));
  const which = await asked(fetch, 'remove_receipt', { payment: 'PL-5', receipt: PAID });
  const left = await kept(fetch, 'remove_receipt', { payment: 'PL-5', receipt: { ...PAID, invoice: '7' } });
  assert.equal(which, 'Two receipts of 100 on 2026-12-02: name the invoice of the one meant');
  assert.deepEqual(left.received.at(-1), PAID);
});

test('AC2 AC3: an agent changes only the terms it names, and puts them back from the history', async () => {
  const fetch = await app();
  const before = await kept(fetch, 'change_payment', { payment: 'PL-1', title: 'Kick-off' });
  const after = await kept(fetch, 'change_payment', { payment: 'PL-1', termsDays: before.termsDays + 5 });
  const step = after.log.length - 1;
  const back = await kept(fetch, 'restore_payment', { payment: 'PL-1', step });
  assert.deepEqual(
    [after.title, after.amount, after.termsDays, back.title, back.termsDays],
    ['Kick-off', before.amount, before.termsDays + 5, 'Kick-off', before.termsDays],
  );
  const [days, was] = [String(before.termsDays + 5), String(before.termsDays)];
  assert.deepEqual(
    [lastOf(after), lastOf(back)],
    [
      ['payment.edit', 'Agent', `Payment changed: terms ${was} d → ${days} d`, 'agreed'],
      ['payment.restore', 'Agent', `Restored as before 2026-12-03 20:15: terms ${days} d → ${was} d`, 'agreed'],
    ],
  );
});

/** The payment filed under a project nobody knew, put on the Website, its day long past. */
function assigned(fetch: Fetch): ReturnType<typeof kept> {
  return kept(fetch, 'change_payment', { payment: 'PL-3', project: 'Acme — Website', remember: true });
}

/** The former names of the projects the copy knows. */
function namesOf({ projects }: Renaming): string[] {
  return projects.known.flatMap(({ formerNames }) => formerNames.map(({ name }) => name));
}

test('AC2: an agent puts a payment off the chart in its place, and its project keeps the name it was filed under', async () => {
  const copy = await renamingCopy();
  const payment = await assigned(await app(undefined, { plan: copy.plans, money: copy.money }));
  assert.deepEqual([payment.log.at(-1)?.action, namesOf(copy)], ['payment.assign', ['Unknown']]);
});

test('AC4: one who may not name the project assigns a payment through their agent only without remembering', async () => {
  const copy = await renamingCopy();
  const access = { areas: { money: 'edit', chart: 'view', settings: 'none' } } as const;
  const swapped = { plan: copy.plans, money: copy.money };
  const call = callerOf(await danasClient('propose', { dana: { role: 'member', access }, swapped }));
  const assign = { payment: 'PL-3', project: 'Acme — Website', dueByContract: '2027-01-15', ...AGREED_BY_DEV };
  const [, refused] = await call('change_payment', { ...assign, remember: true });
  await call('change_payment', assign);
  assert.equal(
    refused,
    'Only one who may change what the project is called may remember this name: assign the payment without remembering it',
  );
  assert.deepEqual([(await copy.payments.get('PL-3'))?.log.length, namesOf(copy)], [1, []]);
});

test('AC2 AC3: an agent says that late money has not come, and takes that back', async () => {
  const fetch = await app();
  await assigned(fetch);
  const said = await kept(fetch, 'say_money_not_come', { payment: 'PL-3' });
  const back = await kept(fetch, 'say_money_not_come', { payment: 'PL-3', takeBack: true });
  assert.deepEqual([said.notCome, back.notCome], [{ date: '2026-12-03', by: 'dev-1' }, undefined]);
  assert.deepEqual(
    [lastOf(said), lastOf(back)],
    [
      ['payment.notCome', 'Agent', 'the money has not come', 'agreed'],
      ['payment.unsaid', 'Agent', 'took back that the money has not come', 'agreed'],
    ],
  );
});

test('AC4: what the page refuses of a payment is refused to an agent, and nothing is changed', async () => {
  const fetch = await appAfter('record_receipt', makeAgentReceipt());
  const payment = 'PL-1';
  assert.deepEqual(
    [
      await asked(fetch, 'change_payment', { payment: 'NOPE-1', title: 'x' }),
      await asked(fetch, 'change_payment', { payment }),
      await asked(fetch, 'change_payment', { payment, title: 'x', remember: true }),
      await asked(fetch, 'change_payment', { payment, project: 'Nowhere' }),
      await asked(fetch, 'change_payment', { payment, currency: 'USD' }),
      await asked(fetch, 'restore_payment', { payment, step: 0 }),
      await asked(fetch, 'remove_receipt', { payment, receipt: { ...PAID, amount: 7 } }),
      await asked(fetch, 'change_receipt', { payment, receipt: PAID, date: '2027-01-01' }),
      await asked(fetch, 'say_money_not_come', { payment }),
    ],
    [
      'No payment «NOPE-1» among those that may be seen',
      'Name at least one field to change',
      'Only a payment off the chart was filed under another name',
      'the plan has no such project',
      'money was already received in EUR: delete those receipts before changing the currency',
      'This line of the history did not change the payment: there is nothing to restore.',
      'No receipt of 7 on 2026-12-02 on this payment',
      'no rate for a day after today',
      'The money of this payment is not late: its day has not passed, or it came.',
    ],
  );
  const { log, received } = await kept(fetch, 'change_payment', { payment, title: 'x' });
  assert.deepEqual([log.length, received.length], [2, 2]);
});

test('AC3: a receipt removed before its values were kept in the history cannot be brought back', async () => {
  const [payments, held] = [await loadedPayments(), storedPayment('PL-1')];
  payments.stored.set('PL-1', { ...held, log: [...held.log, makeLogEntry('receipt.delete')] });
  const refused = await asked(await app(undefined, {}, payments), 'restore_receipt', { payment: 'PL-1' });
  assert.equal(refused, 'The last change of this payment removed no receipt');
});
