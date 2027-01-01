// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The days a person said a task's work began and closed, on a real PostgreSQL as the app's role: read back as they were
 * kept with their lines, tasks saved before unchanged, and the way back stopped while any is said.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { WorkDays } from '@vikha/domain';
import { sql } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { COPY_WORKSPACE, newerThan, rollBack, rollBackThrough, runFile, withWorkspace } from './databases.ts';
import { changed, harborIn, made } from './savedTasks.ts';

/** The migration that keeps the beginning. */
const SAID = '20261231145750_task_beginning_said.sql';

/** What stops the way back. */
const KEPT = { message: 'tasks or task_log holds a day said of the work; keep this migration while any does' };

/** Say these days of the first task made. */
const say = (store: DbTasks, days: Partial<WorkDays>): Promise<string> =>
  changed(store, 'ACME-1', makeTaskChanging({}, days, 'agreed'));

/** The two days each task is kept with, and the lines of its history, its field and its values. */
async function daysIn(store: DbTasks): Promise<unknown[]> {
  return (await store.all()).tasks.map(({ beganSaid, closed, history }) => [
    [beganSaid, closed],
    history.map(({ field, from, to }) => [field, from, to]),
  ]);
}

test('AC3: the days said are kept with a line each, given back by null, and read so by another server too', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ state: 'done' }));
    await say(store, { began: '2026-10-05', closed: '2026-10-09' });
    const lines = [
      ['began', null, '2026-10-05'],
      ['closed', '2026-12-03', '2026-10-09'],
    ];
    const said = [[['2026-10-05', '2026-10-09'], lines]];
    assert.deepEqual([await daysIn(store), await daysIn(new DbTasks(db, COPY_WORKSPACE))], [said, said]);
    await say(store, { began: null, closed: null });
    const back = [
      ['began', '2026-10-05', null],
      ['closed', '2026-10-09', '2026-12-03'],
    ];
    assert.deepEqual(await daysIn(store), [
      [
        [null, '2026-12-03'],
        [...lines, ...back],
      ],
    ]);
  });
}, 120_000);

test('AC3: a task saved before the migration is read as it was, nothing said of its beginning', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ state: 'done' }));
    const before = (await store.all()).tasks;
    await rollBackThrough(db, SAID);
    for (const file of [SAID, ...newerThan(SAID).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    assert.deepEqual((await new DbTasks(db, COPY_WORKSPACE).all()).tasks, before);
    assert.deepEqual(await daysIn(store), [[[null, '2026-12-03'], []]]);
  });
}, 120_000);

test('AC3: the rollback stops while a task or a line of a history says a day, and passes once none does', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ state: 'done' }));
    await say(store, { began: '2026-10-05' });
    for (const file of newerThan(SAID)) await rollBack(db, file);
    await assert.rejects(rollBack(db, SAID), KEPT);
    await sql`update tasks set began_on = null`.execute(db);
    await assert.rejects(rollBack(db, SAID), KEPT);
    await sql`delete from task_log where field = 'began'`.execute(db);
    await rollBack(db, SAID);
  });
}, 120_000);
