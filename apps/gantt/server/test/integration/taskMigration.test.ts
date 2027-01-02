// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migration of the tasks kept in Vikha on a real PostgreSQL as the app's role: every row of a copy upgraded to it
 * stays as it was, and its rollback stops while a task is kept or a number was given.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { importedDoc } from '../support.ts';
import { newerThan, rollBack, rollBackThrough, runFile, withWorkspace } from './databases.ts';
import { heldBy } from './quillbrook.ts';
import { made } from './savedTasks.ts';

/** The migration that keeps the tasks. */
const TASKS = '20261227090945_vikha_own_tasks.sql';

/** Why its rollback stops. */
const KEPT = 'tasks or task_numbers holds what a workspace keeps in Vikha; keep this migration while any does';

/** A workspace with its lists, «Harbor» and the fixtures' payments, its settings as a later migration leaves them. */
async function planted(db: Kysely<Database>, id: string): Promise<void> {
  const scope = scopeFor(id);
  await sql`update workspaces set settings = '{"timeOff": {"calendarId": ""}}'`.execute(db);
  await startWork({ db, scope });
  await new DbProjects(db, scope).add(() => ({ project: makeHarbor(), step: makeMade() }), null);
  await new DbPayments(db, scope).load(importedDoc(), '2026-12-01T10:00');
}

/** The rows of each table of the workspace but its number of changes, which starts over with its own migration. */
async function keptBy(db: Kysely<Database>, id: string): Promise<Record<string, readonly unknown[]>> {
  const held = Object.entries(await heldBy(db, id));
  return Object.fromEntries(held.filter(([table]) => table !== 'workspace_changes'));
}

test('every row a workspace had before it is as it was after it, down and up again', async () => {
  await withWorkspace(async (db, _url, id) => {
    await planted(db, id);
    const before = await keptBy(db, id);
    await rollBackThrough(db, TASKS);
    for (const file of [TASKS, ...newerThan(TASKS).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    assert.deepEqual(await keptBy(db, id), before);
    assert.equal(await made(new DbTasks(db, scopeFor(id))), 'ACME-1');
  });
}, 120_000);

test('its rollback stops while a task is kept, and once none is while a number was given', async () => {
  await withWorkspace(async (db, _url, id) => {
    await planted(db, id);
    await made(new DbTasks(db, scopeFor(id)));
    await assert.rejects(rollBack(db, TASKS), { message: KEPT });
    await sql`delete from tasks`.execute(db);
    await assert.rejects(rollBack(db, TASKS), { message: KEPT });
    await sql`delete from task_numbers`.execute(db);
    await rollBackThrough(db, TASKS);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.tasks') is null as gone`.execute(db);
    assert.deepEqual(rows, [{ gone: true }]);
  });
}, 120_000);
