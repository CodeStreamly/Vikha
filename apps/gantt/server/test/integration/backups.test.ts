// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When all of the copy's data was last saved, in a real PostgreSQL (#260): the moment survives a new connection and
 * a later one replaces it, what is counted is every workspace's, and the way back stops while the moment would be lost.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { DbBackups } from '../../src/infrastructure/database/backups.ts';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { importedDoc } from '../support.ts';
import { newerThan, rollBack, twoWorkspaces, withMigrated } from './databases.ts';
import { harborIn, made } from './savedTasks.ts';

/** The migration that brings the moment. */
const BACKED_UP = '20261230082216_copy_backed_up_at.sql';

/** Mark that the copy has had a workspace, as keeping its first one does. */
async function markCopy(db: Kysely<Database>): Promise<void> {
  await db.insertInto('copy_marks').values({ first_workspace_id: null }).execute();
}

test('one before the moment kept changes nothing, and neither does the same one again', async () => {
  await withMigrated(async (db) => {
    await markCopy(db);
    const store = new DbBackups(db);
    await store.keep('2026-12-30T08:22:16.000Z');
    await store.keep('2026-12-30T08:22:15.000Z');
    await store.keep('2026-12-30T08:22:16.000Z');
    assert.equal(await store.last(), '2026-12-30T08:22:16Z');
  });
});

test('the moment is none at first, survives a new connection, and a later one replaces it', async () => {
  await withMigrated(async (db, url) => {
    await markCopy(db);
    const store = new DbBackups(db);
    const before = await store.last();
    await store.keep('2026-12-29T21:05:00.000Z');
    await store.keep('2026-12-30T08:22:16.000Z');
    const again = connect(url);
    const after = await new DbBackups(again).last();
    await again.destroy();
    assert.deepEqual([before, after], [null, '2026-12-30T08:22:16Z']);
  });
});

test('a copy that holds nothing counts nothing, and was never saved', async () => {
  await withMigrated(async (db) => {
    const store = new DbBackups(db);
    assert.deepEqual([await store.last(), await store.counts()], [null, { items: 0, payments: 0, people: 0 }]);
  });
});

test('the tasks, payments and people of every workspace are counted together', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await made(await harborIn(db, scopeFor(acme)));
    await made(await harborIn(db, scopeFor(lumen)), undefined, 'lumen-works');
    await new DbPayments(db, scopeFor(lumen)).load(importedDoc(), '2026-12-01T10:00');
    const team = (people: number): string =>
      JSON.stringify({ team: { person: Array.from({ length: people }, () => ({ name: 'Dana' })) } });
    await sql`update workspaces set settings = ${team(2)}::jsonb where id = ${acme}::uuid`.execute(db);
    await sql`update workspaces set settings = ${team(3)}::jsonb where id = ${lumen}::uuid`.execute(db);
    const { payments, ...others } = await new DbBackups(db).counts();
    assert.deepEqual([others, payments], [{ items: 2, people: 5 }, importedDoc().payments.length]);
  });
});

test('the way back stops while a moment is kept, and takes the column away while none is', async () => {
  await withMigrated(async (db) => {
    for (const file of newerThan(BACKED_UP)) await rollBack(db, file);
    await markCopy(db);
    await new DbBackups(db).keep('2026-12-30T08:22:16.000Z');
    await assert.rejects(rollBack(db, BACKED_UP), {
      message: "copy_marks says when this copy's data was last saved; without it that is lost",
    });
    await sql`update copy_marks set backed_up_at = null`.execute(db);
    await rollBack(db, BACKED_UP);
    await assert.rejects(new DbBackups(db).last(), /column "backed_up_at" does not exist/u);
  });
}, 120_000);
