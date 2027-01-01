// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migration of the tasks' statuses and types on a real PostgreSQL as the app's role: a workspace made before it gets
 * those Vikha always had, and its rollback stops while any workspace keeps lists of its own.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import {
  newerThan,
  rollBack,
  rollBackThrough,
  runFile,
  twoWorkspaces,
  withMigrated,
  withWorkspace,
} from './databases.ts';

/** The migration that keeps the statuses and types. */
const WORK = '20261226144405_task_statuses_and_types.sql';

/** Whether none of its three tables is there. */
async function isGone(db: Kysely<Database>): Promise<boolean> {
  const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.task_statuses') is null
    and to_regclass('public.task_types') is null and to_regclass('public.task_type_statuses') is null as gone`.execute(
    db,
  );
  return rows[0]?.gone === true;
}

test('every workspace made before it gets the statuses and types Vikha always had', async () => {
  await withMigrated(async (db) => {
    const ids = await twoWorkspaces(db);
    await rollBackThrough(db, WORK);
    const didGo = await isGone(db);
    for (const file of [WORK, ...newerThan(WORK).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    const lists = await Promise.all(ids.map((id) => new DbWork(db, scopeFor(id)).read()));
    assert.deepEqual([didGo, lists], [true, [USUAL_KEPT, USUAL_KEPT]]);
  });
}, 120_000);

test('its rollback stops while a workspace keeps lists of its own, and drops lists nobody changed', async () => {
  await withWorkspace(async (db, _url, id) => {
    for (const file of newerThan(WORK)) await rollBack(db, file);
    const message = "task_statuses or task_types holds a workspace's own list; keep this migration while any does";
    const changes = [
      sql`insert into task_statuses (workspace_id, position, name, means) values (${id}::uuid, 6, 'Testing', 'review')`,
      sql`update task_statuses set name = 'Testing' where word = 'review'`,
      sql`update task_statuses set means = 'waiting' where word = 'review'`,
      sql`delete from task_statuses where word = 'review'`,
      sql`insert into task_types (workspace_id, position, name, level, takes_every_status)
        values (${id}::uuid, 5, 'Research', 'task', true)`,
      sql`update task_types set name = 'Defect' where word = 'bug'`,
      sql`update task_types set takes_every_status = false where word = 'bug'`,
      sql`delete from task_types where word = 'bug'`,
    ];
    for (const change of changes) {
      await sql`truncate task_statuses, task_types, task_type_statuses`.execute(db);
      await startWork({ db, scope: scopeFor(id) });
      await change.execute(db);
      await assert.rejects(rollBack(db, WORK), { message });
    }
    await sql`truncate task_statuses, task_types, task_type_statuses`.execute(db);
    await startWork({ db, scope: scopeFor(id) });
    await rollBack(db, WORK);
    assert.equal(await isGone(db), true);
  });
}, 120_000);
