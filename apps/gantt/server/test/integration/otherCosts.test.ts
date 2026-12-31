// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The company's other costs on a real PostgreSQL: kept with their category, deleted and brought back; what the schema
 * refuses of a category, and the way back of the migration that brought it.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { CostAction } from '@vikha/domain';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeLogEntry, makeStoredTool } from '../factories.ts';
import { makeStoredRent } from '../otherCosts.ts';
import { COPY_WORKSPACE, rollBackThrough, withWorkspace } from './databases.ts';
import { assertNoWayBack, makeAgain } from './goingBack.ts';

/** The migration that keeps the company's other costs. */
const OTHER_COSTS = '20261230102022_other_costs.sql';

/** The office rent of the whole company. */
const RENT = makeStoredRent();

/** The entry of an addition. */
const ADDED = makeLogEntry<CostAction>('cost.add', { at: '2026-12-04T21:50', summary: 's', comment: 'c' });

/** The entry of a delete, ten minutes later. */
const REMOVED = { ...ADDED, action: 'cost.delete', at: '2026-12-04T22:00' } as const;

/** A cost of this kind and category put into the table past the store. */
function inserted(db: Kysely<Database>, kind: string, category: string | null): Promise<unknown> {
  return sql`insert into costs (id, kind, category, title, amount, currency, billing, from_day, workspace_id)
    values ('CO-009', ${kind}, ${category}, 'x', 1, 'USD', 'month', '2026-01-01', (select id from workspaces))`.execute(
    db,
  );
}

test('AC4 AC6: another cost is kept under its category, moved to another one, deleted and brought back', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCosts(db, COPY_WORKSPACE);
    assert.deepEqual(await store.keep(RENT, ADDED, 0), { ...RENT, log: [ADDED] });
    const moved = await store.keep({ ...RENT, category: 'office' }, { ...ADDED, action: 'cost.edit' }, 1);
    await store.remove({ id: 'CO-003', seen: 2 }, REMOVED);
    const deleted = await store.deleted('CO-003');
    const back = await store.restore({ id: 'CO-003', seen: 3 }, { ...ADDED, action: 'cost.restore' });
    assert.deepEqual([moved.category, deleted?.category, back.category], ['office', 'office', 'office']);
    assert.deepEqual(
      (await store.all()).map(({ kind, category }) => [kind, category]),
      [['overhead', 'office']],
    );
  });
});

test('AC4: a cost of another kind is read with no category at all', async () => {
  await withWorkspace(async (db) => {
    const kept = await new DbCosts(db, COPY_WORKSPACE).keep(makeStoredTool(), ADDED, 0);
    assert.equal(Object.hasOwn(kept, 'category'), false);
  });
});

test.each([
  ['overhead', null, 'costs_overhead_category_check'],
  ['tool', 'rent', 'costs_overhead_category_check'],
  ['overhead', 'parking', 'costs_category_check'],
  ['subscription', null, 'costs_kind_check'],
] as const)('AC4: the schema refuses a cost of kind %s under %s', async (kind, category, constraint) => {
  await withWorkspace(async (db) => {
    await assert.rejects(inserted(db, kind, category), { constraint });
  });
});

test('the migration of other costs is not taken back while one is kept, a deleted one too', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCosts(db, COPY_WORKSPACE);
    await store.keep(RENT, ADDED, 0);
    await store.remove({ id: 'CO-003', seen: 1 }, REMOVED);
    const message = 'costs holds 1 other cost(s) of the company, which the version before does not read';
    await assertNoWayBack(db, OTHER_COSTS, message);
    assert.equal((await store.deleted('CO-003'))?.category, 'rent');
  });
}, 120_000);

test('the migration of other costs goes and comes back over a procurement, which stays as it was', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCosts(db, COPY_WORKSPACE);
    const kept = await store.keep(makeStoredTool(), ADDED, 0);
    await rollBackThrough(db, OTHER_COSTS);
    await assert.rejects(inserted(db, 'overhead', 'rent'), /category/u);
    await makeAgain(db, OTHER_COSTS);
    assert.deepEqual(await store.all(), [kept]);
  });
}, 120_000);
