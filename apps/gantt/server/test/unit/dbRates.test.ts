// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The bank's rates in the database: what is written of a day's list, and which rows are a whole one.
 *
 * @remarks
 * What PostgreSQL makes of the statements: `test/integration/ratesKept.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DbRates } from '../../src/infrastructure/database/rates.ts';
import { makeDayRates } from '../rates.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** A row of 1 Dec 2026: so many hryvnias for one unit. */
function makeRateRow(currency: string, unit: string): Record<string, string> {
  return { day: '2026-12-01', currency, uah_per_unit: unit };
}

test("a day's rows are read as dollars for one unit, with whose they are", async () => {
  const rows = [makeRateRow('USD', '40'), makeRateRow('PLN', '10'), makeRateRow('UAH', '1')];
  const { db } = scriptedDatabase(() => rows);
  const list = makeDayRates('2026-12-01', { USD: 1, PLN: 0.25, UAH: 0.025 });
  assert.deepEqual([await new DbRates(db).whole('2026-12-01'), await new DbRates(db).latest('', '')], [list, list]);
});

test.each([
  ['none', []],
  ['single ones of an earlier version', [makeRateRow('EUR', '48.3'), makeRateRow('USD', '42')]],
  ['no dollar', [makeRateRow('UAH', '1')]],
])('a day is not whole with these rows: %s', async (_, rows) => {
  assert.equal(await new DbRates(scriptedDatabase(() => rows).db).whole('2026-12-01'), null);
});

test('a list is written in one statement, in hryvnias for one unit', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  await new DbRates(db).keep('2026-12-01', makeDayRates('2026-11-28', { USD: 1, PLN: 0.25, UAH: 0.025 }));
  const day = '2026-12-01';
  assert.deepEqual(
    asked.map(({ values }) => values),
    [[day, 'USD', 40, day, 'PLN', 10, day, 'UAH', 1]],
  );
});

test('a list with no hryvnia, which nothing could be counted in, is not written', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  await new DbRates(db).keep('2026-12-01', makeDayRates('2026-12-01', { USD: 1, PLN: 0.25 }));
  assert.deepEqual(asked, []);
});
