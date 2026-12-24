// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's public holidays on a real PostgreSQL (#425): the country the page kept in the shared settings moves
 * to the workspace, one Vikha has no list for stays where it was, and the way back gives the country to the page again.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { newerThan, rollBack, runFile, twoWorkspaces, withMigrated } from './databases.ts';

/** The migration that moves the country. */
const MIGRATION = '20261223123746_public_holidays.sql';

/** Keep this document as the shared settings of a workspace. */
async function keepShared(db: Kysely<Database>, workspace: string, document: object): Promise<void> {
  await sql`insert into settings (id, workspace_id, value)
    values (1, ${workspace}, ${JSON.stringify(document)}::jsonb)`.execute(db);
}

/** Give a workspace these public holidays. */
async function keepHolidays(db: Kysely<Database>, workspace: string, holidays: object): Promise<void> {
  await sql`update workspaces set settings = settings || ${JSON.stringify({ holidays })}::jsonb
    where id = ${workspace}::uuid`.execute(db);
}

/** Each workspace's public holidays, in the order the workspaces are named. */
async function holidaysKept(db: Kysely<Database>): Promise<unknown[]> {
  const { rows } = await sql<{
    kept: unknown;
  }>`select settings -> 'holidays' as kept from workspaces order by name`.execute(db);
  return rows.map(({ kept }) => kept);
}

/** Each workspace's shared settings, in the order the workspaces are named. */
async function sharedKept(db: Kysely<Database>): Promise<unknown[]> {
  const { rows } = await sql<{ value: unknown }>`select settings.value from settings
    join workspaces on workspaces.id = settings.workspace_id order by workspaces.name`.execute(db);
  return rows.map(({ value }) => value);
}

test('#425 AC2: the country kept by the page moves to the workspace, and one with no list stays in the page’s settings', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    await rollBack(db, MIGRATION);
    const shared = [
      { lang: 'en', workspace: { holidays: 'PL', currency: 'EUR' } },
      { workspace: { holidays: 'none' } },
    ];
    await keepShared(db, acme, shared[0] ?? {});
    await keepShared(db, lumen, shared[1] ?? {});
    await runFile(db, join(MIGRATIONS, MIGRATION));
    assert.deepEqual(await holidaysKept(db), [{ country: 'PL', off: [], own: [] }, null]);
    assert.deepEqual(await sharedKept(db), shared);
  });
}, 120_000);

test('#425: the way back gives each country to the page, beside what it keeps, and leaves none with the workspace', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    await keepShared(db, acme, { lang: 'en', workspace: { holidays: 'PL', currency: 'EUR' } });
    await keepHolidays(db, acme, { country: 'DE', off: [], own: [] });
    await keepHolidays(db, lumen, { country: 'UA', off: [], own: [] });
    await rollBack(db, MIGRATION);
    assert.deepEqual(await sharedKept(db), [
      { lang: 'en', workspace: { holidays: 'DE', currency: 'EUR' } },
      { workspace: { holidays: 'UA' } },
    ]);
    assert.deepEqual(await holidaysKept(db), [null, null]);
  });
}, 120_000);

test('#425: the way back stops while a workspace keeps a day it works on or a day it added', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    for (const file of newerThan(MIGRATION)) await rollBack(db, file);
    const refused = { message: 'a workspace changed its public holidays; keep this migration while any did' };
    await keepHolidays(db, acme, { country: 'PL', off: ['2027-01-06'], own: [] });
    await assert.rejects(rollBack(db, MIGRATION), refused);
    await keepHolidays(db, acme, { country: 'PL', off: [], own: [{ date: '2026-12-31', name: 'Office closed' }] });
    await assert.rejects(rollBack(db, MIGRATION), refused);
  });
}, 120_000);
