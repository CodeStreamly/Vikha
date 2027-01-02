// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The use cases that add a payment, take it out and put it back (#564): who may, what is kept and shown at once, and
 * what a payment taken out or with no amount refuses until that is settled.
 */
import assert from 'node:assert/strict';
import { moneyOf } from '@vikha/domain';
import { test } from 'vitest';
import type { OpenedAmong } from '../../src/application/money.ts';
import { isAddedHere } from '../../src/domain/addingPayment.ts';
import { LackingRightError } from '../../src/domain/needs.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { paymentsService, receiptChange, termsChange, twoProjects } from '../moneyServices.ts';
import {
  AWAITED,
  makeOut,
  makePaymentSent,
  makeQuestion,
  makeUnpaid,
  NOT_AGREED,
  standingChange,
} from '../openPayments.ts';
import { rightsByEach, rightsOn, spaceWith } from '../rights.ts';
import { importedDoc, loadedPayments, MemoryPayments } from '../support.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** The first payment as an owner opens it. */
const FIRST: OpenedAmong = { id: 'PL-1', seen: 0, ...BY_ITSELF };

/** What adds a payment here. */
const ADD = standingChange('payment.add');

/** The fixtures' payments, the first with nothing received on it. */
async function unpaidFirst(over: Parameters<typeof makeUnpaid>[0] = {}): Promise<MemoryPayments> {
  const store = await loadedPayments();
  store.stored.set('PL-1', makeUnpaid(over));
  return store;
}

/** The rights to do these with the payments of the website and to see those of both projects. */
function rightsToDo(...acts: ('create' | 'change')[]): Rights {
  const seen = { payments: { do: ['see', ...acts], whose: 'projects' } } as const;
  const projects = spaceWith(['acmewebsite']).projects.map(({ id }) => ({ id, team: [] }));
  return rightsByEach([[seen, ['acmewebsite']]], { projects, people: [] });
}

test('AC1: a payment added is kept under an id of our own and is in the plan at once', async () => {
  const store = await loadedPayments();
  const [money, plans] = paymentsService(store);
  const added = await money.add(makePaymentSent(), { ...BY_ITSELF, change: ADD });
  const { plan } = await plans.last();
  assert.ok(isAddedHere(added.id));
  assert.deepEqual(
    plan.payments?.find(({ id }) => id === added.id),
    added,
  );
  assert.deepEqual(
    [added.amount, added.currency, added.dueByContract, added.log?.map(({ by, at }) => [by, at])],
    [1200.5, 'USD', '2027-01-15', [['pm-1', '2026-12-03T14:05']]],
  );
});

test('AC1: with no agreed day it is among those of no day, under its project', async () => {
  const [money, plans] = paymentsService(await loadedPayments());
  const { id } = await money.add(makePaymentSent({ dueByContract: null }), { ...BY_ITSELF, change: ADD });
  const { plan } = await plans.last();
  assert.deepEqual(
    plan.unplaced?.filter((payment) => payment.id === id).map(({ project, reason }) => [project, reason]),
    [['acmewebsite', 'noDate']],
  );
});

test('AC1: the first payment of a company with no payments file starts its money in dollars', async () => {
  const store = new MemoryPayments();
  const [money, plans] = paymentsService(store);
  await money.add(makePaymentSent(), { ...BY_ITSELF, change: ADD });
  const { plan } = await plans.last();
  assert.deepEqual(plan.finance, { reporting: 'USD', rates: { USD: 1 }, paidShare: 0.95 });
  await assert.rejects(
    money.add(makePaymentSent({ currency: 'EUR' }), { ...BY_ITSELF, change: ADD }),
    new RefusedError('EUR is not a currency the plan has a rate for'),
  );
});

test('the payments file imported after a payment was added brings its rates; a second one changes none', async () => {
  const store = new MemoryPayments();
  await paymentsService(store)[0].add(makePaymentSent(), { ...BY_ITSELF, change: ADD });
  await store.load(importedDoc(), '2026-12-05T10:00');
  const first = await store.finance();
  await store.load({ ...importedDoc(), rates: { USD: 1 } }, '2026-12-06T10:00');
  assert.deepEqual([first?.rates, await store.finance()], [{ USD: 1, EUR: 1.2 }, first]);
});

test('AC7: who may not add payments on the project adds none, and learns of no project they do not see', async () => {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  const add = (rights: Rights): Promise<unknown> => money.add(makePaymentSent(), { ...saverOf(rights), change: ADD });
  await assert.rejects(add(rightsToDo('change')), LackingRightError);
  await assert.rejects(add(rightsOn(['lumenworks'])), new RefusedError('the plan has no such project'));
  assert.equal(store.stored.size, (await loadedPayments()).stored.size);
  await assert.doesNotReject(add(rightsToDo('create')));
});

test('AC6: a payment taken out is kept with why, and put back is as it was, its question and history whole', async () => {
  const store = await unpaidFirst({ question: makeQuestion() });
  const [money, plans] = paymentsService(store);
  const out = await money.takeOut(FIRST, 'wontCome', standingChange('payment.out'));
  const { plan } = await plans.last();
  const back = await money.putBack({ ...FIRST, seen: 1 }, standingChange('payment.back'));
  assert.deepEqual(
    [out.out, plan.payments?.find(({ id }) => id === 'PL-1')?.out, back.out, back.question],
    [makeOut({ at: '2026-12-03T14:05' }), makeOut({ at: '2026-12-03T14:05' }), undefined, makeQuestion()],
  );
  const { log, ...kept } = store.stored.get('PL-1') ?? makeUnpaid();
  const { log: none, ...before } = makeUnpaid({ question: makeQuestion() });
  assert.deepEqual([kept, none, log.map(({ action }) => action)], [before, [], ['payment.out', 'payment.back']]);
});

test('AC7: a payment is taken out and put back only by who changes the project’s payments, on the version they opened', async () => {
  const store = await unpaidFirst();
  const [money] = paymentsService(store);
  const take = (over: Partial<OpenedAmong>): Promise<unknown> =>
    money.takeOut({ ...FIRST, ...over }, 'mistake', standingChange('payment.out'));
  await assert.rejects(take({ rights: rightsToDo('create') }), LackingRightError);
  await assert.rejects(take({ rights: rightsOn(['lumenworks']) }), { name: 'NotFoundError' });
  await assert.rejects(take({ seen: 1 }), { name: 'ConflictError' });
  await take({ rights: rightsToDo('change') });
  const back = (rights: Rights): Promise<unknown> =>
    money.putBack({ ...FIRST, seen: 1, rights }, standingChange('payment.back'));
  await assert.rejects(back(rightsToDo('create')), LackingRightError);
  await assert.rejects(money.putBack(FIRST, standingChange('payment.back')), { name: 'ConflictError' });
  await assert.doesNotReject(back(rightsToDo('change')));
});

test('AC6: while a payment is out nothing else of it is saved', async () => {
  const [money] = paymentsService(await unpaidFirst({ out: makeOut() }));
  const refused = new RefusedError('The payment is taken out: put it back first.');
  const said = { action: 'payment.notCome', by: 'dev-1', comment: '', summary: 'no money' } as const;
  await assert.rejects(money.change(FIRST, { terms: { title: 'x' } }, termsChange()), refused);
  await assert.rejects(money.save(FIRST, [{ date: '2026-12-01', amount: 5 }], receiptChange('receipt.add')), refused);
  await assert.rejects(money.say(FIRST, said), refused);
});

test('AC2: money received waits until the payment has an amount, and comes in on one with no agreed day', async () => {
  const received = [{ date: '2026-12-01', amount: 5 }];
  const [money] = paymentsService(await unpaidFirst({ amount: { ...NOT_AGREED, currency: 'USD' } }));
  await assert.rejects(
    money.save(FIRST, received, receiptChange('receipt.add')),
    new RefusedError('The payment has no amount yet: write it before the money received.'),
  );
  const [undated] = paymentsService(await unpaidFirst({ amount: moneyOf(9, 'USD'), epic: null, dueByContract: null }));
  assert.equal((await undated.save(FIRST, received, receiptChange('receipt.add'))).received.length, 1);
});

test('AC4: the question put to a payment by one is answered by another, and both are in its history', async () => {
  const store = await unpaidFirst();
  const [money] = paymentsService(store);
  const asked = await money.change(FIRST, { terms: { question: { on: 'the board decides' } } }, termsChange());
  const answer = termsChange('payment.edit', { by: 'dev-1', comment: '' });
  const answered = await money.change({ ...FIRST, seen: 1 }, { terms: { question: null } }, answer);
  const question = makeQuestion({ at: '2026-12-03T14:05' });
  assert.deepEqual(
    [asked.question, answered.question, answered.log?.map(({ by, before }) => [by, before?.question])],
    [
      question,
      undefined,
      [
        ['pm-1', null],
        ['dev-1', question],
      ],
    ],
  );
});

test('AC3: the amount the client named is written over the day it was awaited since, and the terms before it kept', async () => {
  const store = await unpaidFirst({ amount: AWAITED });
  const [money] = paymentsService(store);
  const saved = await money.change(FIRST, { terms: { amount: 640 } }, termsChange());
  assert.deepEqual(
    [saved.amount, 'amountWhy' in saved, saved.log?.map(({ before }) => [before?.amount, before?.awaitedSince])],
    [640, false, [[null, '2026-11-20']]],
  );
});

test('AC1: a payment is moved only to a project where its person changes payments', async () => {
  const money = twoProjects(await unpaidFirst());
  const move = { terms: { project: 'lumenworks' } };
  const seen = { payments: { do: ['see'], whose: 'projects' } } as const;
  const both = { payments: { do: ['see', 'change'], whose: 'projects' } } as const;
  const ground = { projects: ['acmewebsite', 'lumenworks'].map((id) => ({ id, team: [] })), people: [] };
  const rights = rightsByEach(
    [
      [both, ['acmewebsite']],
      [seen, ['lumenworks']],
    ],
    ground,
  );
  await assert.rejects(money.change({ ...FIRST, rights }, move, termsChange()), LackingRightError);
});
