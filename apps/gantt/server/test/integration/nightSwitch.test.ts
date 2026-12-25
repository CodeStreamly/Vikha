// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switch of the copy's night updates in a real PostgreSQL: a turn survives a new connection with who made it, an
 * upgraded copy gets the one its first workspace's settings held, and the way back puts it into them again.
 *
 * @remarks
 * The copy holds Acme, its first workspace, and Lumen Works beside it.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Settings } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { connect, MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbNightSwitch, DbSettings } from '../../src/infrastructure/database/stores.ts';
import { newerThan, rollBack, runFile, twoWorkspaces, withMigrated } from './databases.ts';

/** The migration that brings the switch. */
const SWITCH = '20261224103621_night_switch.sql';

/** The settings of the two workspaces: Acme's, then Lumen Works'; null where nobody saved any. */
type Saved = readonly [acme: Settings | null, lumen: Settings | null];

/** How long a test that undoes migrations and runs them again may take. */
const LONG = 120_000;

/** Undo the switch's migration, and every newer one before it. */
async function goBack(db: Kysely<Database>): Promise<void> {
  for (const file of [...newerThan(SWITCH), SWITCH]) await rollBack(db, file);
}

/** Run the switch's migration again, and every newer one after it. */
async function upgrade(db: Kysely<Database>): Promise<void> {
  for (const file of [SWITCH, ...newerThan(SWITCH).reverse()]) await runFile(db, join(MIGRATIONS, file));
}

/** The copy's two workspaces by id, Acme named as its first. */
async function acmeAndLumen(db: Kysely<Database>): Promise<[string, string]> {
  const ids = await twoWorkspaces(db);
  await db.insertInto('copy_marks').values({ first_workspace_id: ids[0] }).execute();
  return ids;
}

/** The switch as kept, with who turned it; null before anyone did. */
async function kept(db: Kysely<Database>): Promise<unknown> {
  return (await db.selectFrom('night_switches').select(['is_on', 'chosen_by']).executeTakeFirst()) ?? null;
}

/** The settings each workspace keeps with their version, through the store. */
async function settingsOf(db: Kysely<Database>, ids: readonly string[]): Promise<unknown[]> {
  return await Promise.all(ids.map((id) => new DbSettings(db, scopeFor(id)).read()));
}

test('the switch as last turned survives a new connection, with who turned it', async () => {
  await withMigrated(async (db, url) => {
    const store = new DbNightSwitch(db);
    const read = [await store.read()];
    await store.keep(false, 'Lee');
    read.push(await store.read());
    await store.keep(true, 'Nadia');
    const again = connect(url);
    read.push(await new DbNightSwitch(again).read());
    const row = await kept(again);
    await again.destroy();
    assert.deepEqual([read, row], [[null, false, true], { is_on: true, chosen_by: 'Nadia' }]);
  });
});

test('the schema refuses a second switch, and a turn made by nobody', async () => {
  await withMigrated(async (db) => {
    const second = db.insertInto('night_switches').values({ id: 2, is_on: true, chosen_by: 'Lee' });
    await assert.rejects(second.execute(), /night_switches_id_check/u);
    await assert.rejects(new DbNightSwitch(db).keep(false, ''), /night_switches_chosen_by_check/u);
  });
});

const UPGRADED: readonly (readonly [said: string, settings: Saved, isOn: boolean | null])[] = [
  ['turned off in its first workspace', [{ motto: 'Ship it', autoUpdate: false }, null], false],
  ['turned on in its first workspace', [{ autoUpdate: true }, null], null],
  ['never turned, other settings saved', [{ motto: 'Ship it' }, null], null],
  ['with no settings saved', [null, null], null],
  ['turned off in another workspace alone', [{ motto: 'Ship it' }, { autoUpdate: false }], null],
];

test.each(UPGRADED)(
  'an upgraded copy whose switch was %s keeps it as its first workspace had it, on being no row',
  async (_said, settings, isOn) => {
    await withMigrated(async (db) => {
      const ids = await acmeAndLumen(db);
      await goBack(db);
      const saved = ids.flatMap((id, at) => {
        const value = settings[at] ?? null;
        return value === null ? [] : [{ id: 1, workspace_id: id, value: JSON.stringify(value) }];
      });
      if (saved.length > 0) await db.insertInto('settings').values(saved).execute();
      await upgrade(db);
      assert.deepEqual(await kept(db), isOn === null ? null : { is_on: isOn, chosen_by: null });
    });
  },
  LONG,
);

/** What the way back leaves in the settings: how the switch stood, the settings saved before it, and those after. */
const WENT_BACK: readonly (readonly [stood: string, isOn: boolean | null, before: Saved, after: readonly unknown[]])[] =
  [
    [
      'turned off',
      false,
      [{ motto: 'Ship it' }, { motto: 'Light' }],
      [
        { settings: { motto: 'Ship it', autoUpdate: false }, version: 2 },
        { settings: { motto: 'Light' }, version: 1 },
      ],
    ],
    ['turned off, no settings saved', false, [null, null], [{ settings: { autoUpdate: false }, version: 1 }, null]],
    [
      'turned on over settings that say off',
      true,
      [{ autoUpdate: false }, { autoUpdate: false }],
      [
        { settings: { autoUpdate: true }, version: 2 },
        { settings: { autoUpdate: false }, version: 1 },
      ],
    ],
    [
      'turned off over settings that say so',
      false,
      [{ autoUpdate: false }, null],
      [{ settings: { autoUpdate: false }, version: 1 }, null],
    ],
    ['never turned', null, [{ motto: 'Ship it' }, null], [{ settings: { motto: 'Ship it' }, version: 1 }, null]],
    ['turned on, no settings saved', true, [null, null], [null, null]],
  ];

test.each(WENT_BACK)(
  'the way back puts a switch %s into the first workspace’s settings alone, and nothing where they say so already',
  async (_stood, isOn, before, after) => {
    await withMigrated(async (db) => {
      const ids = await acmeAndLumen(db);
      for (const [at, id] of ids.entries()) {
        const settings = before[at] ?? null;
        if (settings !== null) await new DbSettings(db, scopeFor(id)).keep(JSON.stringify(settings), null);
      }
      if (isOn !== null) await new DbNightSwitch(db).keep(isOn, 'Lee');
      await goBack(db);
      await upgrade(db);
      assert.deepEqual(await settingsOf(db, ids), after);
    });
  },
  LONG,
);

test(
  'a switch turned off is off again after the way back and the upgrade, who turned it no longer said',
  async () => {
    await withMigrated(async (db) => {
      await acmeAndLumen(db);
      await new DbNightSwitch(db).keep(false, 'Lee');
      await goBack(db);
      await upgrade(db);
      assert.deepEqual(await kept(db), { is_on: false, chosen_by: null });
    });
  },
  LONG,
);

test(
  'the way back stops while the switch is off in a copy with no first workspace, and changes nothing',
  async () => {
    await withMigrated(async (db) => {
      await new DbNightSwitch(db).keep(false, 'Lee');
      for (const file of newerThan(SWITCH)) await rollBack(db, file);
      await assert.rejects(rollBack(db, SWITCH), {
        message:
          'night_switches keeps the night updates off, and the copy has no first workspace whose settings could say so',
      });
      const { rows } = await sql`select is_on, chosen_by from night_switches`.execute(db);
      assert.deepEqual(rows, [{ is_on: false, chosen_by: 'Lee' }]);
    });
  },
  LONG,
);
