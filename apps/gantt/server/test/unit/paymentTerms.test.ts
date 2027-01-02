// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The use case of changing a payment's own terms: kept with its line of history, shown at once, put back, or refused
 * with nothing kept.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import { startingFinance } from '../../src/domain/importing.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { termsBefore, termsOf } from '../../src/domain/stored.ts';
import { makeUnpaid } from '../openPayments.ts';
import { makeNewTerms, paymentsService, receiptChange, termsChange, twoProjects } from '../moneyServices.ts';
import { loadedPayments, storedPayment } from '../support.ts';
import { rightsOn } from '../rights.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** The first payment opened with no change in its history yet, by one who sees every project. */
const FIRST = { id: 'PL-1', seen: 0, ...BY_ITSELF } as const;

test('AC1: a changed payment comes back by its new values, under its new project, its milestone kept', async () => {
  const money = twoProjects(await loadedPayments());
  const terms = makeNewTerms();
  const saved = await money.change(FIRST, { terms }, termsChange());
  assert.deepEqual(
    { ...saved, log: saved.log?.length },
    {
      ...{ id: 'PL-1', ...terms, currency: 'EUR', epic: 'AC-2', task: 'AC-5', trigger: 'after', log: 1 },
      invoices: [{ id: 'A-1', number: 'A-1', date: '2026-12-01', amount: 1000 }],
      received: [{ date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' }],
    },
  );
});

test('AC1: the next plan shows the payment by its new values', async () => {
  const [money, plans] = paymentsService(await loadedPayments());
  await money.change(FIRST, { terms: { amount: 900 } }, termsChange());
  const { plan } = await plans.last();
  assert.equal(plan.payments?.find((p) => p.id === 'PL-1')?.amount, 900);
});

test('AC1: a payment off the chart is put in its place, and one with no agreed date leaves the chart with its project', async () => {
  const store = await loadedPayments();
  store.stored.set('PL-5', { ...storedPayment('PL-5'), received: [] });
  const [money, plans] = paymentsService(store);
  const placed = await money.change(
    { ...FIRST, id: 'PL-3' },
    { terms: { project: 'acmewebsite', dueByContract: '2027-01-15' } },
    termsChange('payment.assign'),
  );
  await money.change({ ...FIRST, id: 'PL-5' }, { terms: { dueByContract: null } }, termsChange());
  const { plan } = await plans.last();
  assert.deepEqual(
    [placed.project, placed.dueByContract, plan.unplaced?.map((p) => [p.id, p.reason, p.project, p.log?.length])],
    ['acmewebsite', '2027-01-15', [['PL-5', 'noDate', 'acmewebsite', 1]]],
  );
});

test('AC2: a change adds one line: who, when, why, what changed, and the values before it from the payment itself', async () => {
  const store = await loadedPayments();
  await paymentsService(store)[0].change(FIRST, { terms: { amount: 900 } }, termsChange());
  assert.deepEqual((await store.get('PL-1'))?.log, [
    {
      ...{ at: '2026-12-03T14:05', by: 'pm-1', action: 'payment.edit', comment: 'annex 2 signed' },
      summary: 'Payment changed: amount 1000.00 EUR → 900.00 EUR',
      before: termsOf(storedPayment('PL-1')),
    },
  ]);
});

test('AC3: a refused change keeps nothing', async () => {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  await assert.rejects(money.change(FIRST, { terms: { currency: 'USDT' } }, termsChange()), /USDT is not a currency/u);
  await assert.rejects(money.change(FIRST, { terms: { amount: 9 } }, termsChange('payment.edit', { by: 'omar' })), {
    message: 'who enters it is not a person of the plan',
  });
  assert.deepEqual(await store.get('PL-1'), storedPayment('PL-1'));
});

test('AC4: a restore is a new line that can be restored too; the lines before it stay as they were', async () => {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  await money.change(FIRST, { terms: { amount: 900 } }, termsChange());
  const first = (await store.get('PL-1'))?.log[0];
  const back = await money.change({ ...FIRST, seen: 1 }, { step: 0 }, termsChange('payment.restore'));
  const again = await money.change({ ...FIRST, seen: 2 }, { step: 1 }, termsChange('payment.restore'));
  const log = (await store.get('PL-1'))?.log ?? [];
  assert.deepEqual([back.amount, again.amount, log[0]], [1000, 900, first]);
  assert.deepEqual(
    log.map((step) => [step.action, termsBefore(step)?.amount]),
    [
      ['payment.edit', moneyOf(1000, 'EUR')],
      ['payment.restore', moneyOf(900, 'EUR')],
      ['payment.restore', moneyOf(1000, 'EUR')],
    ],
  );
});

test('AC6: a change of a payment somebody changed since it was opened is refused, naming their change', async () => {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  await money.save(FIRST, [], receiptChange('receipt.delete'));
  await assert.rejects(money.change(FIRST, { terms: { amount: 900 } }, termsChange()), {
    name: 'ConflictError',
    message: /changed since you opened it: 2026-12-03T14:05 dev-1 - receipt.delete/u,
  });
  assert.deepEqual((await store.get('PL-1'))?.amount, moneyOf(1000, 'EUR'));
});

test('AC6: a stale change is refused as stale even when it asks for the values the payment has now', async () => {
  const [money] = paymentsService(await loadedPayments());
  await money.change(FIRST, { terms: { amount: 900 } }, termsChange());
  await assert.rejects(money.change(FIRST, { terms: { amount: 900 } }, termsChange()), { name: 'ConflictError' });
});

test('a payment of a project its person does not see is not found, and a project they do not see is not in the plan', async () => {
  const money = twoProjects(await loadedPayments());
  const change = (id: string, projects: string[]): Promise<unknown> =>
    money.change({ id, seen: 0, ...saverOf(rightsOn(projects)) }, { terms: { project: 'lumenworks' } }, termsChange());
  await assert.rejects(change('PL-1', ['lumenworks']), { name: 'NotFoundError' });
  await assert.rejects(change('PL-3', ['lumenworks']), { name: 'NotFoundError' });
  await assert.rejects(change('PL-404', ['lumenworks']), { name: 'NotFoundError' });
  await assert.rejects(change('PL-1', ['acmewebsite']), /the plan has no such project/u);
});

test('money received is recorded on a payment of a milestone whose date is not agreed', async () => {
  const [money] = paymentsService(await loadedPayments());
  await money.change(FIRST, { terms: { dueByContract: null } }, termsChange());
  const saved = await money.save({ ...FIRST, seen: 1 }, [], receiptChange('receipt.delete'));
  assert.deepEqual([saved.dueByContract, saved.received], [null, []]);
});

test('on a plan with no rates and none offered the payment is moved to no currency but the dollar', async () => {
  const store = await loadedPayments();
  store.stored.set('PL-1', makeUnpaid());
  store.fin = startingFinance('2026-12-01T10:00');
  const [money] = paymentsService(store);
  await assert.rejects(
    money.change(FIRST, { terms: { currency: 'PLN' } }, termsChange()),
    new RefusedError('PLN is not a currency the plan has a rate for'),
  );
  assert.equal((await money.change(FIRST, { terms: { currency: 'USD' } }, termsChange())).currency, 'USD');
});
