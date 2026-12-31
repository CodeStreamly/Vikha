// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment added, left open in part, taken out and put back over MCP (#564), by the page's own rules, each line of its
 * history signed as an agent's.
 *
 * @remarks
 * The workspace's key works over the fixtures' payments: money was received on the first.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { answeredIn, app, asked, TOLD_LOG, type Fetch } from '../agent.ts';
import { told } from '../toolWords.ts';

/** The payment an answer holds, of it what these tests look at. */
const PAYMENT = z.object({
  payment: z.looseObject({
    id: z.string(),
    log: TOLD_LOG,
  }),
});

/** The payments an answer lists, those off the chart too. */
const LISTED = z.object({ payments: z.array(z.looseObject({ id: z.string() })), unplaced: z.array(z.unknown()) });

/** What adds a payment on the website. */
const SENT = { project: 'Acme — Website', title: 'Second part', currency: 'EUR', dueByContract: '2027-01-15' };

/** The payment a tool answers with. */
async function kept(...sent: Parameters<typeof asked>) {
  return (await answeredIn(PAYMENT, ...sent)).payment;
}

/** The payment added by an agent, and the agent's client. */
async function withAdded(): Promise<readonly [Fetch, string]> {
  const fetch = await app();
  return [fetch, (await kept(fetch, 'add_payment', { ...SENT, amount: 300 })).id];
}

test('AC1: an agent adds a payment on a project it names, and the plan has it at once', async () => {
  const [fetch, id] = await withAdded();
  const { payments } = await answeredIn(LISTED, fetch, 'read_payments', {});
  const added = payments.find((payment) => payment.id === id);
  const line = { ...{ at: '2026-12-03T20:15', by: 'dev-1', agent: 'Agent' }, action: 'payment.add', comment: 'agreed' };
  assert.deepEqual(
    [added?.['project'], added?.['amount'], added?.['log']],
    ['acmewebsite', 300, [{ ...line, summary: 'Payment added: 300.00 EUR, date by contract 2027-01-15' }]],
  );
});

test('AC2 AC3 AC4: an agent says that the amount or whether it comes is open, and later settles both', async () => {
  const fetch = await app();
  const open = { amountWhy: 'client', awaitedSince: '2026-11-20', question: 'the board decides' };
  const added = await kept(fetch, 'add_payment', { ...SENT, ...open, dueByContract: null });
  const payment = added.id;
  const waits = await kept(fetch, 'change_payment', { payment, amountWhy: 'notAgreed' });
  const settled = await kept(fetch, 'change_payment', { payment, amount: 450, question: null });
  const doubted = await kept(fetch, 'change_payment', { payment, question: 'the budget' });
  const said = { by: 'dev-1', at: '2026-12-03T20:15' };
  assert.deepEqual(
    [added, waits, settled, doubted].map((one) => [one['amount'], one['amountWhy'], one['question']]),
    [
      [null, 'client', { on: 'the board decides', ...said }],
      [null, 'notAgreed', { on: 'the board decides', ...said }],
      [450, undefined, undefined],
      [450, undefined, { on: 'the budget', ...said }],
    ],
  );
});

test('AC6: an agent takes a payment out with why, and puts it back with no line of the history named', async () => {
  const [fetch, payment] = await withAdded();
  const out = await kept(fetch, 'take_out_payment', { payment, kind: 'wontCome' });
  const back = await kept(fetch, 'restore_payment', { payment });
  const taken = { kind: 'wontCome', comment: 'agreed', by: 'dev-1', at: '2026-12-03T20:15' };
  assert.deepEqual([out['out'], back['out']], [taken, undefined]);
  assert.deepEqual(
    back.log.map(({ action, agent, summary }) => [action, agent, summary]),
    [
      ['payment.add', 'Agent', 'Payment added: 300.00 EUR, date by contract 2027-01-15'],
      ['payment.out', 'Agent', 'Taken out: it will not come'],
      ['payment.back', 'Agent', 'Put back'],
    ],
  );
});

test('AC7: what the page refuses is refused to an agent, and nothing is added', async () => {
  const fetch = await app();
  assert.deepEqual(
    [
      await asked(fetch, 'add_payment', { ...SENT, project: 'Nowhere', amount: 5 }),
      await asked(fetch, 'add_payment', SENT),
      await asked(fetch, 'add_payment', { ...SENT, amount: 0 }),
      await asked(fetch, 'take_out_payment', { payment: 'PL-1', kind: 'mistake' }),
      await asked(fetch, 'take_out_payment', { payment: 'NOPE-1', kind: 'mistake' }),
      await asked(fetch, 'restore_payment', { payment: 'PL-1' }),
    ],
    [
      'the plan has no such project',
      'say why there is no amount: it is not agreed yet, or the client works it out',
      'the amount must be above zero',
      'Money was received on this payment: it is not taken out. Delete the money first if it was entered by mistake.',
      'No payment «NOPE-1» among those that may be seen',
      'The payment is not taken out: there is nothing to put back.',
    ],
  );
  assert.equal((await answeredIn(LISTED, fetch, 'read_payments', {})).payments.length, 3);
});

/** What a client is told of why there is no amount, and since when it is awaited. */
const NO_AMOUNT = {
  amountWhy: 'Why there is no amount: notAgreed, or client while the client works it out',
  awaitedSince: 'Since what day the amount the client works out is awaited, YYYY-MM-DD, today at the latest',
};

test('a client is told what each of the two takes, and what it cannot do without', async () => {
  assert.deepEqual(
    [await told('add_payment'), await told('take_out_payment')],
    [
      [
        'Adds a payment agreed with the client on a project, for one who may create its payments: its amount, or why ' +
          'there is none yet; its day by contract, or that none is agreed; and, when it is not sure to come, what it ' +
          'depends on. A payment already there is changed by change_payment.',
        {
          ...{ project: 'The project, by its id, its name, its code or a former name', title: 'What it is paid for' },
          ...{ amount: undefined, ...NO_AMOUNT, currency: 'The currency of the contract, as EUR' },
          dueByContract: 'The day by contract; null: not agreed',
          question: 'What the payment depends on, while it is in question that it comes',
        },
        ['project', 'title', 'currency', 'dueByContract'],
      ],
      [
        'Takes a payment out for a reason, for one who may change the payments of its project: it stays in the ' +
          'history, is counted in no sum and raises no problem. One with money received is not taken out. ' +
          'restore_payment without a step puts it back.',
        {
          payment: 'The id of the payment (read_payments)',
          kind: 'wontCome: it will not come, and stays in sight; mistake: it was added by mistake, and leaves the list',
        },
        ['payment', 'kind'],
      ],
    ],
  );
});
