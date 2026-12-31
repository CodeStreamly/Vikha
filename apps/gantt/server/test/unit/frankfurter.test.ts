// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The source of the bank's rates: what it asks and how it reads the answer (a fake sender, never the network).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { FRANKFURTER, FrankfurterRates } from '../../src/infrastructure/frankfurter.ts';
import { answer, sender } from '../http.ts';

/** The answer's row that says how many of the currency one dollar is, on 30 Dec 2026 unless given. */
function makeRow(quote: string, rate: number, date = '2026-12-30'): object {
  return { date, base: 'USD', quote, rate };
}

/** The list of a day read out of this answer. */
function listOf(rows: unknown, status = 200): ReturnType<FrankfurterRates['on']> {
  return new FrankfurterRates(sender(answer(rows, status))[0]).on('2026-12-30');
}

test("the bank's whole list of the day is asked for once, and read as dollars for one unit", async () => {
  const [send, asked] = sender(answer([makeRow('PLN', 4), makeRow('UAH', 40), makeRow('USD', 1)]));
  assert.deepEqual(await new FrankfurterRates(send).on('2026-12-30'), {
    name: 'National Bank of Ukraine',
    day: '2026-12-30',
    dollars: new Map(Object.entries({ PLN: 0.25, UAH: 0.025, USD: 1 })),
  });
  const url = `${FRANKFURTER}?base=USD&providers=NBU&date=2026-12-30`;
  assert.deepEqual(asked, [{ method: 'GET', url, timeout: 8 }]);
});

test("metals and the Monetary Fund's unit, listed among the currencies, are left out", async () => {
  const listed = ['XAU', 'XAG', 'PLN', 'XPT', 'XPD', 'XDR'].map((quote) => makeRow(quote, 4));
  assert.deepEqual([...((await listOf(listed))?.dollars ?? [])], [['PLN', 0.25]]);
});

test('a day with no list of its own is told the day its rates are of, and a row left from before is not of it', async () => {
  const rows = [makeRow('HRK', 7, '2022-12-30'), makeRow('PLN', 4, '2026-12-28'), makeRow('UAH', 40, '2026-12-28')];
  const list = await listOf(rows);
  assert.deepEqual([list?.day, [...(list?.dollars.keys() ?? [])]], ['2026-12-28', ['PLN', 'UAH']]);
});

test('a list of which only some rates are in is not taken for the whole one of its day', async () => {
  const before = [makeRow('CZK', 20, '2026-12-29'), makeRow('UAH', 40, '2026-12-29'), makeRow('USD', 1, '2026-12-29')];
  await assert.rejects(
    listOf([makeRow('PLN', 4), ...before]),
    new Error('only some of the rates of 2026-12-30 are in, and the others are of an earlier day'),
  );
  await assert.rejects(listOf([makeRow('PLN', 4), makeRow('EUR', 0.8), ...before.slice(1)]));
});

test('a day before the first list has none', async () => {
  assert.equal(await listOf([]), null);
});

test.each([429, 503])('an answer that is an error throws: %i', async (status) => {
  await assert.rejects(listOf('busy', status), new RegExp(`HTTP ${String(status)}`, 'u'));
});

test.each([
  ['a rate of nothing', makeRow('PLN', 0)],
  ['a rate that is a word', { ...makeRow('PLN', 4), rate: '4' }],
  ['another base', { ...makeRow('PLN', 4), base: 'EUR' }],
  ['a currency that is no code', makeRow('zloty', 4)],
  ['a day that is none', makeRow('PLN', 4, '2026-02-30')],
])('an answer of another shape throws: %s', async (_, row) => {
  await assert.rejects(listOf([row]));
});
