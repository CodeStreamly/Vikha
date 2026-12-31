// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A company's money in a currency nobody gave a rate for (#791): the rate offered that day is taken and kept, and the
 * plan is drawn whatever the source of the rates answers.
 *
 * @remarks
 * The company has no payments file unless a test loads one; its clock stands on 3 Dec 2026 until a test moves it.
 */
import assert from 'node:assert/strict';
import type { GanttPlan } from '@vikha/domain';
import { test, vi } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { addMoney, makeCompany, type Company } from '../company.ts';
import { makeStoredRent } from '../otherCosts.ts';
import { FakeRates, makeDayRates, MemoryRates } from '../rates.ts';
import { rightsOn } from '../rights.ts';
import { importedDoc, loadedPayments, MemoryPayments } from '../support.ts';

/** The first day of the tests, and the next, when the bank gives more for a zloty. */
const [TODAY, TOMORROW] = ['2026-12-03', '2026-12-04'];

/** What one zloty is worth when it is first used, and whose rate that is. */
const TAKEN = { rate: 0.25, from: { name: 'National Bank of Ukraine', day: TODAY } };

/** The plan of the company once a payment of 4000 zloty is added. */
async function withZloty(company: Company): Promise<GanttPlan> {
  await addMoney(company, 'PLN');
  return (await company.plans.last()).plan;
}

test('AC1: a company with no payments file adds a payment in zlotys, counted at the rate of that day', async () => {
  const company = makeCompany();
  const { payments = [], finance, paymentsAsOf } = await withZloty(company);
  assert.deepEqual(
    [payments.map(({ amount, currency }) => [amount, currency]), finance?.rates, finance?.rateSources, paymentsAsOf],
    [[[4000, 'PLN']], { USD: 1, PLN: TAKEN.rate }, { PLN: TAKEN.from }, `${TODAY}T14:05`],
  );
  assert.deepEqual(company.payments.fin?.rates, { USD: 1, PLN: TAKEN.rate });
});

test("AC2: the bank's rate moves the next day, and the company's does not", async () => {
  const source = new FakeRates({ [TOMORROW]: makeDayRates(TOMORROW, { USD: 1, PLN: 0.3, UAH: 0.025 }) });
  const company = makeCompany({ source });
  await withZloty(company);
  company.clock.day = TOMORROW;
  await company.plans.reloadPayments();
  const { finance } = (await company.plans.last()).plan;
  assert.deepEqual(
    [finance?.rates, finance?.rateSources, finance?.offered?.['PLN']],
    [{ USD: 1, PLN: TAKEN.rate }, { PLN: TAKEN.from }, 0.3],
  );
});

test("AC3: a rate of the payments file is not replaced by the bank's, and has no source", async () => {
  const { finance } = await withZloty(makeCompany({ payments: await loadedPayments() }));
  assert.deepEqual(
    [finance?.rates, finance?.rateSources],
    [{ USD: 1, EUR: 1.2, PLN: TAKEN.rate }, { PLN: TAKEN.from }],
  );
});

test('AC3: the first payments file gives its own rates over those taken, which stay for its other currencies', async () => {
  const company = makeCompany();
  await withZloty(company);
  await company.payments.load({ ...importedDoc(), rates: { USD: 1, EUR: 1.2 } }, `${TODAY}T15:00`);
  const first = (await company.payments.finance())?.rates;
  await company.payments.load({ ...importedDoc(), rates: { USD: 1, PLN: 0.5 } }, `${TODAY}T16:00`);
  const after = { USD: 1, EUR: 1.2, PLN: TAKEN.rate };
  assert.deepEqual([first, (await company.payments.finance())?.rates], [after, after]);
});

test("AC3: the first payments file leaves no rate that nobody's source gave, and such a currency gets the bank's", async () => {
  const company = makeCompany();
  const example = { rates: { USD: 1, EUR: 1.08, PLN: 0.2 }, paidShare: 0.95, payments: [], gaps: [] };
  await company.payments.load(example, `${TODAY}T10:00`);
  await company.payments.load({ ...importedDoc(), rates: { USD: 1, EUR: 1.2 } }, `${TODAY}T15:00`);
  const first = (await company.payments.finance())?.rates;
  const { finance } = await withZloty(company);
  assert.deepEqual([first, finance?.rateSources], [{ USD: 1, EUR: 1.2 }, { PLN: TAKEN.from }]);
});

test('AC4: a payment in a currency the bank does not know is refused, as one with no rate is', async () => {
  const refusal = new RefusedError('USDT is not a currency the plan has a rate for');
  await assert.rejects(addMoney(makeCompany(), 'USDT'), refusal);
});

test('AC5: with the bank silent and no list kept the plan is drawn, and only the dollar may be used', async () => {
  const company = makeCompany({ source: new FakeRates({ [TODAY]: new Error('timed out') }) });
  const { plan, notes } = await company.plans.last();
  assert.deepEqual(
    [plan.finance, 'paymentsAsOf' in plan, notes],
    [
      { reporting: 'USD', rates: { USD: 1 }, paidShare: 0.95 },
      false,
      ['Payments: none imported yet; the chart shows no payments'],
    ],
  );
  await assert.rejects(withZloty(company), new RefusedError('PLN is not a currency the plan has a rate for'));
  assert.deepEqual(company.reporter.reports, [[new Error('timed out'), { action: 'read the rates of the day' }]]);
});

test('AC5: with the bank silent the latest list kept gives the rate, with the day it is of', async () => {
  const cache = new MemoryRates();
  await cache.keep('2026-12-01', makeDayRates('2026-12-01'));
  const company = makeCompany({ source: new FakeRates({ [TODAY]: new Error('timed out') }), cache });
  const { finance } = await withZloty(company);
  assert.deepEqual(finance?.rateSources, { PLN: { ...TAKEN.from, day: '2026-12-01' } });
});

test('AC8: a currency known only by money closed to a person is refused them as one nobody uses', async () => {
  const source = new FakeRates({ [TOMORROW]: makeDayRates(TOMORROW, { USD: 1, UAH: 0.025 }) });
  const [unused, closed] = [makeCompany({ source }), makeCompany({ source })];
  await addMoney(closed, 'PLN', { project: 'lumenworks' });
  unused.clock.day = TOMORROW;
  closed.clock.day = TOMORROW;
  await Promise.all([unused.plans.reloadPayments(), closed.plans.reloadPayments()]);
  const [rights, refused] = [
    rightsOn(['acmewebsite']),
    new RefusedError('PLN is not a currency the plan has a rate for'),
  ];
  await assert.rejects(addMoney(unused, 'PLN', { rights }), refused);
  await assert.rejects(addMoney(closed, 'PLN', { rights }), refused);
  await addMoney(closed, 'PLN');
  assert.equal(closed.payments.stored.size, 2);
});

test('AC5: a plan waits for no source while a list is kept, and is offered the rates of that list', async () => {
  const cache = new MemoryRates();
  await cache.keep('2026-12-01', makeDayRates('2026-12-01'));
  const company = makeCompany({ source: { on: () => new Promise(() => undefined) }, cache });
  const { finance } = (await company.plans.last()).plan;
  assert.deepEqual(finance?.offeredFrom?.['PLN'], { ...TAKEN.from, day: '2026-12-01' });
});

test('AC1: a rate to be kept is of the day itself, though the list of an earlier one is at hand', async () => {
  const cache = new MemoryRates();
  await cache.keep('2026-12-01', makeDayRates('2026-12-01', { USD: 1, PLN: 0.2, UAH: 0.025 }));
  const company = makeCompany({ cache });
  company.costs.stored.set('CO-003', makeStoredRent({ amount: { minor: 150_000, currency: 'PLN' } }));
  const { finance } = (await company.plans.last()).plan;
  assert.deepEqual([finance?.rates, finance?.rateSources], [{ USD: 1, PLN: TAKEN.rate }, { PLN: TAKEN.from }]);
});

test('a rate that could not be kept is on the plan all the same, and the failure is told', async () => {
  const company = makeCompany();
  const failure = new Error('the disk is full');
  Object.assign(company.payments, { keepRates: () => Promise.reject(failure) });
  const { finance } = await withZloty(company);
  assert.deepEqual([finance?.rates, finance?.rateSources], [{ USD: 1, PLN: TAKEN.rate }, { PLN: TAKEN.from }]);
  assert.deepEqual(company.reporter.reports[0], [failure, { action: 'keep the rates taken' }]);
});

test('a rate that could not be kept is kept at the next reading, once, though nothing was saved since', async () => {
  const payments = new MemoryPayments();
  const company = makeCompany({ payments, lastChange: () => Promise.resolve(payments.stored.size) });
  const keeping = vi.spyOn(company.payments, 'keepRates').mockRejectedValueOnce(new Error('the connection is gone'));
  await addMoney(company, 'PLN');
  const before = company.payments.fin?.rates;
  await company.plans.last();
  await company.plans.last();
  assert.deepEqual([before, company.payments.fin?.rates], [{ USD: 1 }, { USD: 1, PLN: TAKEN.rate }]);
  assert.equal(keeping.mock.calls.length, 2);
});

test('a plan where every currency has a rate writes none', async () => {
  const company = makeCompany();
  await withZloty(company);
  Object.assign(company.payments, { keepRates: () => Promise.reject(new Error('written again')) });
  await company.plans.reloadPayments();
  assert.deepEqual(company.reporter.reports, []);
});

test('a cost alone gets its rate too, and the company still has no payments', async () => {
  const company = makeCompany();
  company.costs.stored.set('CO-003', makeStoredRent({ amount: { minor: 150_000, currency: 'PLN' } }));
  const { plan, notes } = await company.plans.last();
  assert.deepEqual(
    [plan.finance?.rates, 'paymentsAsOf' in plan, 'payments' in plan],
    [{ USD: 1, PLN: 0.25 }, false, false],
  );
  assert.deepEqual(notes, ['Payments: none imported yet; the chart shows no payments']);
  assert.equal((await withZloty(company)).paymentsAsOf, `${TODAY}T14:05`);
});
