// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day each person last came into each workspace, on a real PostgreSQL (#388): one row a person in a workspace, moved
 * by a later day alone, and gone with its workspace.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbVisits, lastAmong } from '../../src/infrastructure/database/visits.ts';
import { DbWorkspaceAddresses } from '../../src/infrastructure/database/workspaceAddresses.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makeKey } from '../workspaces.ts';
import { twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** Every day kept: the workspace, whose it is, the day, and whether its row was changed since it was made. */
async function keptIn(db: Kysely<Database>): Promise<(readonly [string, string, string, boolean])[]> {
  const rows = await db
    .selectFrom('workspace_visits')
    .select(['workspace_id', 'email', 'last_on', sql<boolean>`updated_at IS NOT NULL`.as('isChanged')])
    .orderBy('last_on')
    .orderBy('email')
    .execute();
  return rows.map((row) => [row.workspace_id, row.email, row.last_on, row.isChanged]);
}

test('AC1: nobody has a day until one is kept, then it is read for that person alone', async () => {
  await withWorkspace(async (db, _url, acme) => {
    const visits = new DbVisits(db);
    const lastOf = async (email: string): Promise<string | null> =>
      (await lastAmong(db, [acme], email)).get(acme) ?? null;
    const before = await lastOf(makeEmail());
    await visits.keep(acme, makeEmail(), '2026-12-07');
    assert.deepEqual([before, await lastOf(makeEmail()), await lastOf(makeEmail('omar'))], [null, '2026-12-07', null]);
  });
});

test('AC1: the same day kept twice leaves its row as it was made', async () => {
  await withWorkspace(async (db, _url, acme) => {
    const visits = new DbVisits(db);
    await visits.keep(acme, makeEmail(), '2026-12-07');
    await visits.keep(acme, makeEmail(), '2026-12-07');
    assert.deepEqual(await keptIn(db), [[acme, 'dana@acme.example', '2026-12-07', false]]);
  });
});

test('AC1: a later day takes the place of the one kept, no other person’s nor workspace’s row touched', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const visits = new DbVisits(db);
    await visits.keep(acme, makeEmail(), '2026-12-05');
    await visits.keep(acme, makeEmail('omar'), '2026-12-06');
    await visits.keep(lumen, makeEmail(), '2026-12-07');
    await visits.keep(acme, makeEmail(), '2026-12-08');
    assert.deepEqual(await keptIn(db), [
      [acme, 'omar@acme.example', '2026-12-06', false],
      [lumen, 'dana@acme.example', '2026-12-07', false],
      [acme, 'dana@acme.example', '2026-12-08', true],
    ]);
  });
});

test('AC1: a deleted workspace takes its days with it, and another’s stay', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const visits = new DbVisits(db);
    await visits.keep(acme, makeEmail(), '2026-12-07');
    await visits.keep(lumen, makeEmail(), '2026-12-07');
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    assert.deepEqual(await keptIn(db), [[lumen, 'dana@acme.example', '2026-12-07', false]]);
  });
});

test('#766 AC2: the workspace anybody came into last is found, the oldest before anybody did, none in an empty copy', async () => {
  await withMigrated(async (db) => {
    const [visits, addresses] = [new DbVisits(db), new DbWorkspaceAddresses(db)];
    const found = [await addresses.enteredLast()];
    const [acme, lumen] = await twoWorkspaces(db);
    found.push(await addresses.enteredLast());
    for (const [workspace, who, day] of [
      [lumen, 'dana', '2026-12-07'],
      [acme, 'omar', '2026-12-07'],
      [lumen, 'dana', '2026-12-08'],
    ] as const) {
      await visits.keep(workspace, makeEmail(who), day);
      found.push(await addresses.enteredLast());
    }
    assert.deepEqual(found, [null, acme, lumen, acme, lumen]);
  });
});
