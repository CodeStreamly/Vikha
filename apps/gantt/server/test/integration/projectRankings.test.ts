// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the page that ranks a workspace's projects said, kept on a real PostgreSQL for every server of the workspace. */
import assert from 'node:assert/strict';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import { lastChange } from '../../src/infrastructure/database/changes.ts';
import { DbProjectRankings } from '../../src/infrastructure/database/projectRankings.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';

/** The priorities a page of this address gave the projects of a workspace. */
const rankedBy = (db: Kysely<Database>, id: string, page = 'ranks'): DbProjectRankings =>
  new DbProjectRankings(db, scopeFor(id), page);

test('the priorities one server kept are read by another, and are of their workspace and their page alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const before = await rankedBy(db, acme).read();
    await rankedBy(db, acme).keep({ Harbor: 10, 'Pier — Site': 5 }, 1);
    const read = [rankedBy(db, acme), rankedBy(db, lumen), rankedBy(db, acme, 'another')].map((ranks) => ranks.read());
    assert.deepEqual([before, ...(await Promise.all(read))], [{}, { Harbor: 10, 'Pier — Site': 5 }, {}, {}]);
  });
});

test('a change of the workspace is only a reading that differs, not one of the same rows in another order', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const kept = async (ranks: Record<string, number>, page?: string): Promise<number> => {
      await rankedBy(db, acme, page).keep(ranks, 1);
      return lastChange({ db, scope: scopeFor(acme) });
    };
    const numbers = [await kept({ Harbor: 10, Pier: 5 }), await kept({ Pier: 5, Harbor: 10 })];
    numbers.push(await kept({ Harbor: 1, Pier: 5 }), await kept({ Harbor: 1, Pier: 5 }, 'another'));
    assert.deepEqual([numbers, await rankedBy(db, acme).read()], [[1, 1, 2, 3], {}]);
  });
});

test('a reading older than the one kept changes nothing, also when the same was read again since', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const [store, scope] = [rankedBy(db, acme), scopeFor(acme)];
    await store.keep({ Harbor: 10 }, 1);
    await store.keep({ Harbor: 10 }, 3);
    await store.keep({ Harbor: 1 }, 2);
    assert.deepEqual([await store.read(), await lastChange({ db, scope })], [{ Harbor: 10 }, 1]);
  });
});
