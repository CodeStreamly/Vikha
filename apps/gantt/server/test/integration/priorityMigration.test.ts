// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migration of the workspaces' own priorities on a real PostgreSQL as the app's role: every task made before it
 * stays as it was, and its rollback stops while anything is kept that the three starting ones cannot say.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { COPY_WORKSPACE, newerThan, rollBack, runFile, withWorkspace } from './databases.ts';
import { harborIn, made } from './savedTasks.ts';

/** The migration that keeps the priorities. */
const PRIORITIES = '20261231142522_workspace_task_priorities.sql';

/** Every column of every task's row, in the order they were made. */
async function rowsOf(db: Kysely<Database>): Promise<readonly unknown[]> {
  const { rows } = await sql`SELECT * FROM tasks ORDER BY title`.execute(db);
  return rows;
}

test('#808 AC1: every task made before it stays as it was, down and up again, and nothing is kept', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    for (const priority of ['high', 'low', null]) {
      await made(tasks, makeTaskAdding({ priority, title: `Of ${priority ?? 'none'}` }));
    }
    await sql`UPDATE tasks SET priority = NULL WHERE title = 'Of none'`.execute(db);
    const before = await rowsOf(db);
    for (const file of [...newerThan(PRIORITIES), PRIORITIES]) await rollBack(db, file);
    for (const file of [PRIORITIES, ...newerThan(PRIORITIES).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    assert.deepEqual([await rowsOf(db), await new DbWork(db, COPY_WORKSPACE).read()], [before, USUAL_KEPT]);
  });
}, 120_000);

test('its rollback stops while a list, a choice or a task’s own priority is kept, and goes once none is', async () => {
  await withWorkspace(async (db, _url, id) => {
    await made(await harborIn(db));
    for (const file of newerThan(PRIORITIES)) await rollBack(db, file);
    const message =
      "task_priorities, project_priorities or tasks holds a priority of a workspace's own; keep this migration while any does";
    const kept = [
      sql`insert into task_priorities (workspace_id, position, name, color) values (${id}::uuid, 0, 'Critical', 'red')`,
      sql`insert into project_priorities (workspace_id, project, priority, is_first)
        values (${id}::uuid, 'harbor', 'high', true)`,
      sql`update tasks set priority = 'critical'`,
    ];
    for (const row of kept) {
      await row.execute(db);
      await assert.rejects(rollBack(db, PRIORITIES), { message });
      await sql`truncate task_priorities, project_priorities`.execute(db);
      await sql`update tasks set priority = null`.execute(db);
    }
    await rollBack(db, PRIORITIES);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.task_priorities') is null
      and to_regclass('public.project_priorities') is null as gone`.execute(db);
    assert.deepEqual(rows, [{ gone: true }]);
    await assert.rejects(sql`update tasks set priority = 'critical'`.execute(db), /tasks_priority_check/u);
  });
}, 120_000);
