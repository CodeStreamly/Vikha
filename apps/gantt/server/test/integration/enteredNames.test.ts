// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The names a copy on its own machine was entered by (#379), on a real PostgreSQL as the app's role: kept once under
 * their key, an address never two names', listed the last used first, dropped by its address alone, and a rollback that
 * refuses to lose them.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { nameEmail, nameKey } from '../../src/domain/enteredNames.ts';
import { DbEnteredNames } from '../../src/infrastructure/database/enteredNames.ts';
import { DbVisits } from '../../src/infrastructure/database/visits.ts';
import { newerThan, queriesOf, rollBack, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** The name as the copy keeps it: as spelt, with its own address. */
function makeKeptName(name: string): { readonly name: string; readonly email: string } {
  return { name, email: nameEmail(name) };
}

test('a name is kept once under its key, its first spelling kept, and an address taken by another name is refused', async () => {
  await withMigrated(async (db) => {
    const names = new DbEnteredNames(db);
    const kept = await names.keep(nameKey('Ola Berg'), makeKeptName('Ola Berg'));
    const again = await names.keep(nameKey('OLA berg'), makeKeptName('OLA berg'));
    const taken = await names.keep(nameKey('Dana'), { name: 'Dana', email: nameEmail('Ola Berg') });
    assert.deepEqual(
      [kept, again, taken, await names.byKey(nameKey(' ola  berg')), await names.byKey(nameKey('Dana'))],
      [makeKeptName('Ola Berg'), null, null, makeKeptName('Ola Berg'), null],
    );
  });
}, 60_000);

test('#379 AC1: the names are listed the last used first, one that never came in after them', async () => {
  await withWorkspace(async (db, _url, acme) => {
    const [names, visits] = [new DbEnteredNames(db), new DbVisits(db)];
    for (const name of ['Omar', 'Ola', 'Dana']) await names.keep(nameKey(name), makeKeptName(name));
    const listed = async (): Promise<string[]> => (await names.all()).map(({ name }) => name);
    const orders = [await listed()];
    for (const [name, day] of [
      ['Dana', '2026-12-07'],
      ['Ola', '2026-12-07'],
      ['Dana', '2026-12-08'],
    ] as const) {
      await visits.keep(acme, nameEmail(name), day);
      orders.push(await listed());
    }
    assert.deepEqual(orders, [
      ['Omar', 'Ola', 'Dana'],
      ['Dana', 'Omar', 'Ola'],
      ['Ola', 'Dana', 'Omar'],
      ['Dana', 'Ola', 'Omar'],
    ]);
  });
}, 60_000);

test('#379 AC1: a name in two workspaces stands by the last of its visits, whichever it was to', async () => {
  await withMigrated(async (db) => {
    const [names, visits, [acme, second]] = [new DbEnteredNames(db), new DbVisits(db), await twoWorkspaces(db)];
    for (const name of ['Dana', 'Ola']) await names.keep(nameKey(name), makeKeptName(name));
    await visits.keep(acme, nameEmail('Dana'), '2026-12-07');
    await visits.keep(acme, nameEmail('Ola'), '2026-12-07');
    await visits.keep(second, nameEmail('Dana'), '2026-12-07');
    assert.deepEqual(await names.all(), [makeKeptName('Dana'), makeKeptName('Ola')]);
  });
}, 60_000);

test('names that never came in are listed the first entered first, with one query for one name or twenty', async () => {
  await withMigrated(async (db) => {
    const names = new DbEnteredNames(db);
    await names.keep(nameKey('Ola'), makeKeptName('Ola'));
    const one = await queriesOf(db, (counting) => new DbEnteredNames(counting).all());
    for (let at = 2; at <= 20; at += 1)
      await names.keep(nameKey(`Dana ${String(at)}`), makeKeptName(`Dana ${String(at)}`));
    const twenty = await queriesOf(db, (counting) => new DbEnteredNames(counting).all());
    const all = await names.all();
    assert.deepEqual(
      [one, twenty, all.length, all[0], all[1]],
      [1, 1, 20, makeKeptName('Ola'), makeKeptName('Dana 2')],
    );
  });
}, 60_000);

test('a name dropped by its address leaves the others, may be kept again as spelt then, and dropping none is no error', async () => {
  await withMigrated(async (db) => {
    const names = new DbEnteredNames(db);
    for (const name of ['Ola', 'Dana']) await names.keep(nameKey(name), makeKeptName(name));
    await names.drop(nameEmail('Ola').toUpperCase());
    await names.drop(nameEmail('Omar'));
    const left = await names.all();
    await names.keep(nameKey('OLA'), makeKeptName('OLA'));
    assert.deepEqual([left, await names.all()], [[makeKeptName('Dana')], [makeKeptName('Dana'), makeKeptName('OLA')]]);
  });
}, 60_000);

test('the names roll back while none is kept, and the rollback stops while one is', async () => {
  await withMigrated(async (db) => {
    for (const file of newerThan('20261220210337_entered_names.sql')) await rollBack(db, file);
    await new DbEnteredNames(db).keep(nameKey('Ola'), makeKeptName('Ola'));
    await assert.rejects(rollBack(db, '20261220210337_entered_names.sql'), {
      message: 'entered_names holds the names this copy was entered by; keep this migration while any is kept',
    });
    const { rows } = await sql<{ name: string }>`select name from entered_names`.execute(db);
    assert.deepEqual(rows, [{ name: 'Ola' }]);
  });
}, 60_000);
