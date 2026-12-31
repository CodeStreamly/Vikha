// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The planning rates of a workspace: which are taken for its records, which stay, and which its reader is told of.
 */
import assert from 'node:assert/strict';
import type { GanttFinance, PayDay } from '@vikha/domain';
import { test } from 'vitest';
import { startingFinance } from '../../src/domain/importing.ts';
import {
  financeOf,
  financeSeen,
  ratesToTake,
  withFile,
  withoutPayments,
  withTaken,
} from '../../src/domain/planningRates.ts';
import type { StoredFinance } from '../../src/domain/stored.ts';
import { makePlanCost, makePlanPayment } from '../planning.ts';
import { makeDayRates } from '../rates.ts';

/** The bank's rates of 3 Dec 2026, and whose they are. */
const FROM = { name: 'National Bank of Ukraine', day: '2026-12-03' };

/** The settings of a company whose file gave the euro's rate, a zloty's taken from the bank on 1 Dec 2026. */
function makeKept(over: Partial<StoredFinance> = {}): StoredFinance {
  const rateSources = { PLN: { ...FROM, day: '2026-12-01' } };
  return { ...startingFinance('2026-12-01T10:00'), rates: { USD: 1, EUR: 1.2, PLN: 0.24 }, rateSources, ...over };
}

/** The same settings on a plan, with what the bank offers on 3 Dec 2026. */
function makeWhole(): GanttFinance {
  return financeOf(makeKept(), makeDayRates());
}

/** The day of a payment in this currency, its amount closed. */
function makePayDay(currency: string): PayDay {
  return {
    ...{ id: 'P-2', project: 'site', epic: 'AC-1', task: null, trigger: 'after', title: 'Milestone 2', termsDays: 0 },
    ...{ currency, amount: 0, closed: true, amountWhy: null, awaitedSince: null, question: null },
    ...{ dueByContract: '2026-12-10', invoices: [], received: [] },
  };
}

test('a rate is taken for each currency of a record that has none, whatever kind of record it is', () => {
  const records = {
    payments: [makePlanPayment({ currency: 'PLN' })],
    unplaced: [{ ...makePlanPayment({ currency: 'CZK' }), label: 'Site', reason: 'noDate' as const }],
    costs: [makePlanCost({ currency: 'EUR' }), makePlanCost({ currency: 'USD' })],
    payDays: [makePayDay('UAH')],
  };
  const offered = makeDayRates('2026-12-03', { USD: 1, PLN: 0.25, CZK: 0.04, EUR: 1.15, UAH: 0.025, GBP: 1.3 });
  assert.deepEqual(ratesToTake(startingFinance(null), records, offered), {
    ...{ reporting: 'USD', paidShare: 0.95, since: null },
    rates: { USD: 1, PLN: 0.25, CZK: 0.04, EUR: 1.15, UAH: 0.025 },
    rateSources: { PLN: FROM, CZK: FROM, EUR: FROM, UAH: FROM },
  });
});

test('nothing is taken where every record has a rate, none is offered for it, or nothing is offered at all', () => {
  const [zloty, tether] = [makePlanPayment({ currency: 'PLN' }), makePlanPayment({ currency: 'USDT' })];
  const taken = [
    ratesToTake(makeKept(), { payments: [zloty] }, makeDayRates()),
    ratesToTake(makeKept(), { payments: [tether] }, makeDayRates()),
    ratesToTake(startingFinance(null), { payments: [zloty] }, null),
    ratesToTake(startingFinance(null), {}, makeDayRates()),
  ];
  assert.deepEqual(taken, [null, null, null, null]);
});

test('a rate of a unit worth less than a cent keeps ten decimals', () => {
  const dong = { payments: [makePlanPayment({ currency: 'VND' })] };
  const taken = ratesToTake(startingFinance(null), dong, makeDayRates('2026-12-03', { USD: 1, VND: 1 / 25_975 }));
  assert.equal(taken?.rates['VND'], 0.0000384986);
});

test('AC3: a rate already there stays when another is taken for the same currency, with whose it is', () => {
  const taken = makeKept({ rates: { USD: 1, EUR: 1.15, PLN: 0.25, UAH: 0.025 } });
  const both = withTaken(makeKept(), { ...taken, rateSources: { EUR: FROM, PLN: FROM, UAH: FROM } });
  assert.deepEqual(
    [both.rates, both.rateSources],
    [
      { USD: 1, EUR: 1.2, PLN: 0.24, UAH: 0.025 },
      { PLN: { ...FROM, day: '2026-12-01' }, UAH: FROM },
    ],
  );
});

test('a plan says whose the rates are and what is offered only where there is any', () => {
  assert.deepEqual(financeOf(startingFinance(null), null), { reporting: 'USD', rates: { USD: 1 }, paidShare: 0.95 });
  const [offered, offeredFrom] = [{ PLN: 0.25 }, { PLN: FROM }];
  assert.deepEqual(financeOf(startingFinance(null), makeDayRates('2026-12-03', { USD: 1, PLN: 0.25 })), {
    ...{ reporting: 'USD', rates: { USD: 1 }, paidShare: 0.95 },
    ...{ offered, offeredFrom },
  });
});

test('one sent a record in the currency is told its kept rate, and no other for it', () => {
  const { rates, rateSources, offered } = financeSeen(makeWhole(), {
    payments: [makePlanPayment({ currency: 'PLN' })],
  });
  assert.deepEqual(
    [rates, rateSources, Object.keys(offered ?? {})],
    [{ USD: 1, EUR: 1.2, PLN: 0.24 }, { PLN: { ...FROM, day: '2026-12-01' } }, ['UAH']],
  );
});

test('AC8: the rates of a payments file go to whoever sees money, whatever currency they are sent', () => {
  const given = { reporting: 'USD', rates: { USD: 1, EUR: 1.2 }, paidShare: 0.95 };
  assert.deepEqual(financeSeen(given, {}), given);
});

test('AC8: a taken rate whose currency is in no record sent is told as offered, at the rate of today', () => {
  const told = financeSeen(makeWhole(), { payments: [makePlanPayment({ currency: 'EUR' })] });
  assert.deepEqual(told, {
    ...{ reporting: 'USD', rates: { USD: 1, EUR: 1.2 }, paidShare: 0.95 },
    offered: { PLN: 0.25, UAH: 0.0238095238 },
    offeredFrom: { PLN: FROM, UAH: FROM },
  });
});

test('AC8: with nothing offered today such a rate is not told at all', () => {
  const told = financeSeen(financeOf(makeKept(), null), {});
  assert.deepEqual(told, { reporting: 'USD', rates: { USD: 1, EUR: 1.2 }, paidShare: 0.95 });
});

test('AC2: once no payment is left, the rates taken for the currencies still used stay with whose they are', () => {
  const [used, ofFileOnly] = [new Set(['PLN', 'EUR', 'USD']), new Set(['EUR', 'USD'])];
  const sources = { PLN: { ...FROM, day: '2026-12-01' }, UAH: FROM };
  const kept = makeKept({ rates: { USD: 1, EUR: 1.2, PLN: 0.24, UAH: 0.025 }, rateSources: sources, paidShare: 0.9 });
  assert.deepEqual(withoutPayments(kept, used), {
    ...{ reporting: 'USD', paidShare: 0.95, since: null },
    ...{ rates: { USD: 1, PLN: 0.24 }, rateSources: { PLN: sources.PLN } },
  });
  assert.equal(withoutPayments(kept, ofFileOnly), null);
});

test('AC3: the first payments file is over all but the rates taken from a source for its other currencies', () => {
  const given = { ...startingFinance('2026-12-04T10:00'), rates: { USD: 1, EUR: 1.1 }, paidShare: 0.9 };
  const kept = makeKept({ rates: { USD: 1, EUR: 1.2, GBP: 1.27, PLN: 0.24 } });
  assert.deepEqual(withFile(given, kept), {
    ...given,
    ...{ rates: { USD: 1, EUR: 1.1, PLN: 0.24 }, rateSources: { PLN: { ...FROM, day: '2026-12-01' } } },
  });
  assert.equal(withFile(given, null), given);
});
