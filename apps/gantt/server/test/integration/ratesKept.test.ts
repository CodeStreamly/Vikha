// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rates on a real PostgreSQL (#791): a day's list kept whole and read back, beside the single rates of an earlier
 * version; and the planning rates a workspace takes from it, which never replace one already there.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { startingFinance } from '../../src/domain/importing.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import type { StoredFinance } from '../../src/domain/stored.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbRates } from '../../src/infrastructure/database/rates.ts';
import { makeDayRates } from '../rates.ts';
import { importedDoc } from '../support.ts';
import { COPY_WORKSPACE, queriesOf, rollBackThrough, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';
import { assertNoWayBack, makeAgain } from './goingBack.ts';
import { paymentsLoaded } from './stores.ts';

/** The migration that keeps where a rate came from. */
const MIGRATION = '20261230132412_planning_rate_sources.sql';

/** Whose the rates are that these workspaces take. */
const FROM = { name: 'National Bank of Ukraine', day: '2026-12-03' };

/** A list of 1 Dec 2026 whose rates come back from hryvnias as they were. */
const EVEN = { USD: 1, PLN: 0.25, UAH: 0.025 };

/** What is taken for zlotys on 3 Dec 2026, at this rate. */
function makeTaken(rate = 0.25, over: Partial<StoredFinance> = {}): StoredFinance {
  return { ...startingFinance(null), rates: { USD: 1, PLN: rate }, rateSources: { PLN: FROM }, ...over };
}

/** A list of the dollar, the hryvnia and this many other currencies. */
function makeLong(others: number): Record<string, number> {
  const named = Array.from({ length: others }, (_, at): [string, number] => [`X${String.fromCharCode(65 + at)}X`, 0.5]);
  return { USD: 1, UAH: 0.025, ...Object.fromEntries(named) };
}

test('a list is kept whole for its day and read back, and one kept already stays', async () => {
  await withMigrated(async (db) => {
    const rates = new DbRates(db);
    assert.equal(await rates.whole('2026-12-01'), null);
    await rates.keep('2026-12-01', makeDayRates('2026-12-01', EVEN));
    await rates.keep('2026-12-01', makeDayRates('2026-12-01', { ...EVEN, PLN: 0.5 }));
    assert.deepEqual(await rates.whole('2026-12-01'), makeDayRates('2026-12-01', EVEN));
  });
});

test('single rates of an earlier version are no list, stay as they are and are filled up to one', async () => {
  await withMigrated(async (db) => {
    const rates = new DbRates(db);
    await sql`insert into nbu_rates (day, currency, uah_per_unit)
      values ('2026-12-01', 'USD', 40), ('2026-12-01', 'EUR', 46)`.execute(db);
    assert.deepEqual([await rates.whole('2026-12-01'), await rates.latest('2026-11-21', '2026-12-01')], [null, null]);
    await rates.keep('2026-12-01', makeDayRates('2026-12-01', { ...EVEN, EUR: 2 }));
    assert.deepEqual((await rates.whole('2026-12-01'))?.dollars.get('EUR'), 1.15);
  });
});

test('the latest list is of the last whole day between the two', async () => {
  await withMigrated(async (db) => {
    const rates = new DbRates(db);
    await rates.keep('2026-11-20', makeDayRates('2026-11-20', EVEN));
    await rates.keep('2026-11-28', makeDayRates('2026-11-28', EVEN));
    await sql`insert into nbu_rates (day, currency, uah_per_unit) values ('2026-11-29', 'USD', 40)`.execute(db);
    await rates.keep('2026-12-04', makeDayRates('2026-12-04', EVEN));
    const days = [await rates.latest('2026-11-20', '2026-12-03'), await rates.latest('2026-11-29', '2026-12-03')];
    assert.deepEqual(days, [makeDayRates('2026-11-28', EVEN), null]);
  });
});

test('a list of one currency and of twenty takes the same number of queries', async () => {
  await withMigrated(async (db) => {
    const queries = (day: string, others: number): Promise<number> =>
      queriesOf(db, async (counted) => {
        const rates = new DbRates(counted);
        await rates.keep(day, makeDayRates(day, makeLong(others)));
        await rates.whole(day);
        await rates.latest(day, day);
      });
    assert.deepEqual([await queries('2026-12-01', 1), await queries('2026-12-02', 20)], [3, 3]);
  });
});

test('AC1 AC2: a rate taken is kept with whose it is, and another for the same currency leaves it', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    assert.deepEqual([await store.keepRates(makeTaken()), await store.finance()], [makeTaken(), makeTaken()]);
    const later = { name: FROM.name, day: '2026-12-04' };
    const both = { rates: { USD: 1, PLN: 0.3, EUR: 1.1 }, rateSources: { PLN: later, EUR: later } };
    assert.deepEqual(await store.keepRates(makeTaken(0.3, both)), {
      ...makeTaken(),
      ...{ rates: { USD: 1, PLN: 0.25, EUR: 1.1 }, rateSources: { PLN: FROM, EUR: later } },
    });
  });
});

test('two servers that take a rate at once keep one, and both are answered it', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const [one, two] = await Promise.all([store.keepRates(makeTaken(0.25)), store.keepRates(makeTaken(0.3))]);
    assert.deepEqual([one, two], [await store.finance(), await store.finance()]);
  });
});

test('AC3: the first payments file gives its rates over those taken, a later one none', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const taken = { rates: { USD: 1, PLN: 0.25, EUR: 1.1 }, rateSources: { PLN: FROM, EUR: FROM } };
    await store.keepRates(makeTaken(0.25, taken));
    await store.load(importedDoc(), '2026-12-04T10:00');
    const first = await store.finance();
    assert.deepEqual(
      [first?.rates, first?.rateSources, first?.since],
      [{ USD: 1, EUR: 1.2, PLN: 0.25 }, { PLN: FROM }, '2026-12-04T10:00'],
    );
    await store.load({ ...importedDoc(), rates: { USD: 1, PLN: 0.5 } }, '2026-12-05T10:00');
    assert.deepEqual([await store.finance(), await store.keepRates(makeTaken(0.3))], [first, first]);
  });
});

test('AC3: a rate with no source that was there before the first payments file goes when it comes', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.keepRates(makeTaken(0.25, { rates: { USD: 1, PLN: 0.25, GBP: 1.27 } }));
    await store.load(importedDoc(), '2026-12-04T10:00');
    const kept = await store.finance();
    assert.deepEqual([kept?.rates, kept?.rateSources], [{ USD: 1, EUR: 1.2, PLN: 0.25 }, { PLN: FROM }]);
  });
});

test('a rate taken in one workspace is not another’s, and one that is gone takes none', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbPayments(db, sql`${acme}::uuid`), new DbPayments(db, sql`${lumen}::uuid`)];
    await ours.keepRates(makeTaken());
    assert.deepEqual([await ours.finance(), await theirs.finance()], [makeTaken(), null]);
    await sql`delete from workspaces where id = ${lumen}::uuid`.execute(db);
    await assert.rejects(theirs.keepRates(makeTaken()), RefusedError);
  });
});

test('the rollback stops while a workspace keeps a rate taken, or rates and no payment', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.keepRates(makeTaken());
    const taken = 'a workspace keeps a planning rate taken from a source; keep this migration while any does';
    await assertNoWayBack(db, MIGRATION, taken);
    await sql`update finance set rate_sources = '{}'`.execute(db);
    const unpaid = 'a workspace keeps money settings and has no payments; keep this migration while any does';
    await assertNoWayBack(db, MIGRATION, unpaid);
    assert.deepEqual(await store.finance(), makeTaken(0.25, { rateSources: {} }));
  });
}, 120_000);

test('the settings of a payments file stay through the rollback and the migration again', async () => {
  await withWorkspace(async (db) => {
    const store = await paymentsLoaded(db);
    const before = await store.finance();
    await rollBackThrough(db, MIGRATION);
    await makeAgain(db, MIGRATION);
    assert.deepEqual(await store.finance(), before);
  });
}, 120_000);
