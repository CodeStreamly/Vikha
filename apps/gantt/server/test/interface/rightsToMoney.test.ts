// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each right to change money and time off, on the page and by an agent: one whose role has that act alone may, and one
 * whose role has every other act may not.
 *
 * @remarks
 * The workspace is `test/oneRight.ts`'s.
 */
import assert from 'node:assert/strict';
import type { CostAction, GanttCost, TimeOffAction } from '@vikha/domain';
import { test } from 'vitest';
import type { TimeOffSent } from '../../src/domain/keepingTimeOff.ts';
import { makeAgentCost, makeAgentReceipt, makeLogEntry } from '../factories.ts';
import { receiptChange, termsChange } from '../moneyServices.ts';
import { makePaymentSent, standingChange } from '../openPayments.ts';
import { answeredByRight, KEPT_RECEIPT, WAITING_ID } from '../oneRight.ts';
import { makePlanCost } from '../planning.ts';
import { FIRST_ID, makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';

/** What both doors answer to work that is done. */
const DONE = ['done', 'done'];

/** What both doors answer to one who may not do this to the money. */
const NO_MONEY = [
  [403, 'You may not edit the money of this workspace'],
  'The person who allowed this client may not edit the money of this workspace',
];

/** What the page answers when what it brings back was never removed. */
function notDeleted(what: string): readonly [number, string] {
  return [422, `This ${what} was not deleted: there is nothing to restore.`];
}

/** Why time off is not theirs to change. */
const NOT_DECIDING = 'Only one who may edit time off does this';

/** The page's save of a procurement of the website. */
function costSent(action: CostAction, over: Partial<GanttCost> = {}): [string, object] {
  const change = { action, by: 'dev-1', comment: 'agreed', summary: 'told by the page' };
  return ['/api/costs', { cost: makePlanCost({ id: null, project: 'acmewebsite', ...over }), change }];
}

/** The page's step on the time off of pm-1 of this id, or on none yet. */
function offSent(action: TimeOffAction, id: string | null, over: Partial<TimeOffSent> = {}): [string, object] {
  const off = makeSentTimeOff({ person: 'pm-1', ...over });
  return ['/api/time-off', { id, seen: id === null ? 0 : 1, off, change: makeTimeOffChange(action) }];
}

test('money that came is recorded by the right to make payments', async () => {
  const { payment, date, amount } = makeAgentReceipt();
  const received = [KEPT_RECEIPT, { date, amount, rate: 1.15, rateSource: 'nbu' }];
  const answers = await answeredByRight(['payments.create'], {
    page: ['/api/payments/PL-1', { payment: { received }, seen: 0, change: receiptChange('receipt.add') }],
    tool: ['record_receipt', { payment, date, amount }],
  });
  assert.deepEqual(answers, [DONE, NO_MONEY]);
});

test('the terms of a payment are changed by the right to change payments', async () => {
  const answers = await answeredByRight(['payments.change'], {
    page: ['/api/payments/PL-1', { payment: { amount: 900 }, seen: 0, change: termsChange() }],
    tool: ['change_payment', { payment: 'PL-1', amount: 900 }],
  });
  assert.deepEqual(answers, [DONE, NO_MONEY]);
});

test('#564 AC7: a payment is added by the right to create payments', async () => {
  const payment = makePaymentSent();
  const answers = await answeredByRight(['payments.create'], {
    page: ['/api/payments', { payment, change: { ...standingChange('payment.add'), summary: '' } }],
    tool: ['add_payment', { ...payment }],
  });
  assert.deepEqual(answers, [DONE, NO_MONEY]);
});

test('#564 AC6: a payment is taken out, and put back, by the right to change payments', async () => {
  const [out, back] = [standingChange('payment.out'), standingChange('payment.back')];
  const kind = 'mistake';
  const [taken, returned] = [
    await answeredByRight(['payments.change'], {
      page: ['/api/payments/PL-1', { payment: { out: { kind } }, seen: 0, change: { ...out, summary: '' } }],
      tool: ['take_out_payment', { payment: 'PL-1', kind }],
    }),
    await answeredByRight(['payments.change'], {
      page: ['/api/payments/PL-1', { seen: 0, change: { ...back, summary: '' } }],
      tool: ['restore_payment', { payment: 'PL-1' }],
    }),
  ];
  const isPaid =
    'Money was received on this payment: it is not taken out. Delete the money first if it was entered by mistake.';
  const isThere = 'The payment is not taken out: there is nothing to put back.';
  assert.deepEqual(
    [taken, returned],
    [
      [[[422, isPaid], isPaid], NO_MONEY],
      [[[422, isThere], isThere], NO_MONEY],
    ],
  );
});

test('money that came is taken off by the right to delete payments', async () => {
  const { date, amount } = KEPT_RECEIPT;
  const answers = await answeredByRight(['payments.delete'], {
    page: ['/api/payments/PL-1', { payment: { received: [] }, seen: 0, change: receiptChange('receipt.delete') }],
    tool: ['remove_receipt', { payment: 'PL-1', receipt: { date, amount } }],
  });
  assert.deepEqual(answers, [DONE, NO_MONEY]);
});

test('a procurement is entered, changed and taken away each by its own right', async () => {
  const { by, comment, ...cost } = makeAgentCost({ project: 'acmewebsite' });
  assert.deepEqual([by, comment], ['dev-1', 'new seat']);
  const held = { id: 'CO-001', log: [makeLogEntry('cost.add' as const)] };
  const [entered, changed, removed] = [
    await answeredByRight(['costs.create'], { page: costSent('cost.add'), tool: ['record_cost', cost] }),
    await answeredByRight(['costs.change'], {
      page: costSent('cost.edit', { ...held, amount: 45 }),
      tool: ['change_cost', { cost: 'CO-001', amount: 45 }],
    }),
    await answeredByRight(['costs.delete'], {
      page: costSent('cost.delete', held),
      tool: ['remove_cost', { cost: 'CO-001' }],
    }),
  ];
  assert.deepEqual(
    [entered, changed, removed],
    [
      [DONE, NO_MONEY],
      [DONE, NO_MONEY],
      [DONE, NO_MONEY],
    ],
  );
});

test('what was removed is brought back by the right to enter it', async () => {
  const held = { id: 'CO-001', log: [makeLogEntry('cost.add' as const)] };
  const [cost, receipt] = [
    await answeredByRight(['costs.create'], {
      page: costSent('cost.restore', held),
      tool: ['restore_cost', { cost: 'CO-001' }],
    }),
    await answeredByRight(['payments.create'], {
      page: ['/api/payments/PL-1', { payment: { received: [] }, seen: 0, change: receiptChange('receipt.restore') }],
      tool: ['restore_receipt', { payment: 'PL-1' }],
    }),
  ];
  assert.deepEqual(
    [cost, receipt],
    [
      [[notDeleted('procurement'), 'No procurement «CO-001» was removed'], NO_MONEY],
      [[notDeleted('receipt'), 'The last change of this payment removed no receipt'], NO_MONEY],
    ],
  );
});

test('somebody else’s time off is entered and answered by the right to decide', async () => {
  const [entered, approved] = [
    await answeredByRight(['timeOff.decide'], {
      page: offSent('timeOff.add', null),
      tool: ['add_time_off', { person: 'pm-1', from: '2026-12-21' }],
    }),
    await answeredByRight(['timeOff.decide'], {
      page: offSent('timeOff.approve', WAITING_ID),
      tool: ['decide_time_off', { timeOff: WAITING_ID, decision: 'approve' }],
    }),
  ];
  assert.deepEqual(
    [entered, approved],
    [
      [DONE, [[403, NOT_DECIDING], 'done']],
      [DONE, [[403, NOT_DECIDING], NOT_DECIDING]],
    ],
  );
});

test('somebody else’s time off is asked for by the right to enter it', async () => {
  const answers = await answeredByRight(['timeOff.create'], {
    page: offSent('timeOff.ask', null),
    tool: ['add_time_off', { person: 'pm-1', from: '2026-12-21' }],
  });
  const own = 'A person asks for their own time off only';
  assert.deepEqual(answers, [DONE, [[403, own], 'done']]);
});

test('somebody else’s time off is changed by the right to change or to decide', async () => {
  const answers = await answeredByRight(['timeOff.change', 'timeOff.decide'], {
    page: offSent('timeOff.edit', FIRST_ID, { note: 'Flu' }),
    tool: ['change_time_off', { timeOff: FIRST_ID, note: 'Flu' }],
  });
  const untold = `No time off «${FIRST_ID}» among those that may be changed`;
  assert.deepEqual(answers, [DONE, DONE, [[403, NOT_DECIDING], untold]]);
});

test('somebody else’s time off is taken back by the right to delete or to decide', async () => {
  const answers = await answeredByRight(['timeOff.delete', 'timeOff.decide'], {
    page: offSent('timeOff.withdraw', FIRST_ID),
    tool: ['withdraw_time_off', { timeOff: FIRST_ID }],
  });
  assert.deepEqual(answers, [DONE, DONE, [[403, NOT_DECIDING], NOT_DECIDING]]);
});
