// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The number of a workspace's last change on a real PostgreSQL: each save moves its own workspace's by one, in its own
 * transaction, a pull moves none; another server over the database draws the plan with what was saved; and a workspace
 * deleted takes its number with it.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { changing, lastChange, tellChanged, tellEach, tellPulled } from '../../src/infrastructure/database/changes.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSettings } from '../../src/infrastructure/database/stores.ts';
import { heldStoresOver } from '../../src/infrastructure/database/heldStores.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import { partsFor } from '../../src/parts.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { ratesOver } from '../rates.ts';
import { folder, KeptReports } from '../serving.ts';
import { makeKey, makeWorkspaceSettings } from '../workspaces.ts';
import { newerThan, rollBackThrough, runFile, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';
import { harborIn, made } from './savedTasks.ts';
import { namesAndInvitations } from './workspaceWrites.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { taskAskerBy } from '../savers.ts';

/** The migration that brings the numbers. */
const NUMBERS = '20261230224500_workspace_change_numbers.sql';

/** The number of the last change of each of these workspaces. */
const numbersOf = (db: Kysely<Database>, ids: readonly string[]): Promise<number[]> =>
  Promise.all(ids.map((id) => lastChange({ db, scope: scopeFor(id) })));

/** The workspaces that have a row of their own, with the number it holds. */
async function rowsOf(db: Kysely<Database>): Promise<(readonly [string, string])[]> {
  const rows = await db.selectFrom('workspace_changes').select(['workspace_id', 'change_number']).execute();
  return rows.map((row) => [row.workspace_id, row.change_number]);
}

test('AC1: each save of a project, a status, a type, a priority, a task, a link or a comment moves the number by one', async () => {
  await withWorkspace(async (db, _url, id) => {
    const moved: Record<string, number> = {};
    let [before = -1] = await numbersOf(db, [id]);
    const first = before;
    for (const [name, save] of namesAndInvitations(db, id)) {
      await save();
      const [now = -1] = await numbersOf(db, [id]);
      moved[name] = now - before;
      before = now;
    }
    const projects = { 'projects learned': 1, 'project renamed': 1, 'project made': 1 };
    const lists = { 'status added': 1, 'another status added': 1, 'type added': 1 };
    const ranks = { 'project given its priorities': 1, 'priority added': 1 };
    const tasks = { 'task made': 1, 'task linked': 1, 'task changed': 1, 'task commented on': 1 };
    assert.deepEqual(
      [first, moved],
      [0, { ...projects, ...lists, ...ranks, ...tasks, invitation: 1, 'invitation used': 1 }],
    );
  });
});

test('AC2: a save undone and a save refused leave the number as it was, and so does a pull', async () => {
  await withWorkspace(async (db, _url, id) => {
    const at = { db, scope: scopeFor(id) };
    await tellChanged(at);
    const within: number[] = [];
    const undone = db.transaction().execute(async (trx) => {
      await tellChanged({ ...at, db: trx });
      within.push(await lastChange({ ...at, db: trx }));
      throw new Error('undone');
    });
    await assert.rejects(undone, /^Error: undone$/u);
    await assert.rejects(
      changing(at, () => Promise.reject(new Error('refused'))),
      /^Error: refused$/u,
    );
    await tellPulled(at);
    assert.deepEqual([within, await numbersOf(db, [id])], [[2], [1]]);
  });
});

test('a save in one workspace never moves the number of another', async () => {
  await withMigrated(async (db) => {
    const ids = await twoWorkspaces(db);
    await new DbSettings(db, scopeFor(ids[1])).keep('{"motto": "Ours"}', null);
    assert.deepEqual(await numbersOf(db, ids), [0, 1]);
  });
});

test('a write of several workspaces moves the number of each once, however they are named', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const told: number[][] = [];
    for (const named of [[lumen, acme, lumen], [acme, lumen], [lumen], []]) {
      await db.transaction().execute((trx) => tellEach(trx, named));
      told.push(await numbersOf(db, [acme, lumen]));
    }
    assert.deepEqual(told, [
      [1, 1],
      [2, 2],
      [2, 3],
      [2, 3],
    ]);
  });
});

test('writes made at once are each counted, those that name the same workspaces in another order too', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const both = Array.from({ length: 20 }, (_, at) => (at % 2 === 0 ? [acme, lumen] : [lumen, acme]));
    await Promise.all(both.map((named) => db.transaction().execute((trx) => tellEach(trx, named))));
    assert.deepEqual(await numbersOf(db, [acme, lumen]), [20, 20]);
  });
});

test('a workspace deleted takes its number with it, and telling of one that is gone fails nothing', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await tellChanged({ db, scope: scopeFor(acme) });
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    await tellChanged({ db, scope: scopeFor(acme) });
    await tellChanged({ db, scope: scopeFor(null) });
    await db.transaction().execute((trx) => tellEach(trx, [acme, lumen]));
    assert.deepEqual([await rowsOf(db), await numbersOf(db, [acme])], [[[lumen, '1']], [0]]);
  });
});

/** Acme's parts as one more server over this database makes them, its tracker never asked. */
function serverOver(db: Kysely<Database>, id: string): ReturnType<typeof partsFor> {
  const settings = makeWorkspaceSettings({ origin: 'made' });
  const [store, folders] = [new DbWorkspaces(db, new Sealer(makeKey())), new WorkspaceFolders(folder())];
  const beside = { accounts: () => null, rates: ratesOver(), reporter: new KeptReports(), filed: { text: null } };
  return partsFor(
    { ...{ env: {}, db, store, folders }, ...{ isFirst: false, storesOf: heldStoresOver(db).of, ...beside } },
    { ...makeKeptWorkspace({ settings }), id },
  );
}

test('AC1 AC2: a task saved through one server is read through another, which draws nothing again after it', async () => {
  await withWorkspace(async (db, _url, id) => {
    const store = await harborIn(db, scopeFor(id));
    const [server, other] = [await serverOver(db, id), await serverOver(db, id)];
    const before = (await server.plans.last()).plan.items.map(({ key }) => key);
    await other.plans.rebuiltAfter(() => made(store), BY_ITSELF.heldStill);
    const {
      item: { key, title },
    } = await server.tasks.read(taskAskerBy('dev-1'), 'acme-1');
    const drawn = (await server.plans.last()).plan.projects;
    const again = (await server.plans.last()).plan.projects;
    assert.deepEqual([before, key, title, again === drawn], [[], 'ACME-1', 'Checkout', true]);
  });
});

test('a workspace made before the numbers starts at none, down and up again, and moves from there', async () => {
  await withWorkspace(async (db, _url, id) => {
    await tellChanged({ db, scope: scopeFor(id) });
    await rollBackThrough(db, NUMBERS);
    const { rows } = await sql<{ gone: boolean }>`
      select to_regclass('public.workspace_changes') is null as gone`.execute(db);
    for (const file of [NUMBERS, ...newerThan(NUMBERS).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    const upgraded = await rowsOf(db);
    await tellChanged({ db, scope: scopeFor(id) });
    assert.deepEqual([rows, upgraded, await numbersOf(db, [id])], [[{ gone: true }], [[id, '0']], [1]]);
  });
}, 120_000);
