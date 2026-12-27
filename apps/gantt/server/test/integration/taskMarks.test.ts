// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priority and the labels of the tasks kept in Vikha on a real PostgreSQL as the app's role (#492): read back as they
 * were kept, a task saved before them unchanged, and the way back stopped while any task has or had one.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { newerThan, rollBack, rollBackThrough, runFile, withWorkspace } from './databases.ts';
import { changed, harborIn, made } from './savedTasks.ts';

/** The migration that adds both. */
const MARKS = '20261227140111_task_priority_and_labels.sql';

/** Why its rollback stops. */
const KEPT = 'tasks or task_log holds a chosen priority or labels; keep this migration while any does';

test('AC1, AC2, AC4: both are read back as they were kept, made and changed, with their lines', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ priority: 'high', labels: ['Launch', 'Site'] }));
    const to = { priority: 'low', labels: ['Site'] } as const;
    const was = { priority: 'high', labels: ['Launch', 'Site'] } as const;
    const asked = makeTaskChanging({ ...was, labels: [...was.labels] }, { ...to, labels: [...to.labels] });
    await changed(store, 'ACME-1', asked);
    const [task] = (await store.all()).tasks;
    assert.deepEqual(
      [task?.draft.priority, task?.draft.labels, task?.history.map(({ field, from, to: now }) => [field, from, now])],
      [
        'low',
        ['Site'],
        [
          ['priority', 'high', 'low'],
          ['labels', ['Launch', 'Site'], ['Site']],
        ],
      ],
    );
    await changed(store, 'ACME-1', makeTaskChanging({ labels: ['Site'] }, { labels: [] }));
    assert.equal((await store.all()).tasks[0]?.draft.labels, null);
  });
});

test('AC1: a task saved before keeps everything, of the usual priority where its type has one', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ kind: 'epic' }));
    await made(store, makeTaskAdding({ parent: 'ACME-1', description: 'By card' }));
    await sql`update tasks set priority = null`.execute(db);
    const before = (await store.all()).tasks;
    await rollBackThrough(db, MARKS);
    for (const file of [MARKS, ...newerThan(MARKS).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    const after = (await store.all()).tasks;
    assert.deepEqual(after, before);
    assert.deepEqual(
      after.map(({ draft }) => [draft.priority, draft.labels, draft.description]),
      [
        [null, null, null],
        ['normal', null, 'By card'],
      ],
    );
  });
}, 120_000);

test('its rollback stops while a task has a chosen priority or labels, or a history tells of one', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ priority: 'high' }));
    for (const file of newerThan(MARKS)) await rollBack(db, file);
    await assert.rejects(rollBack(db, MARKS), { message: KEPT });
    await sql`update tasks set priority = 'normal', labels = array['Launch']`.execute(db);
    await assert.rejects(rollBack(db, MARKS), { message: KEPT });
    await sql`update tasks set labels = null`.execute(db);
    for (const field of ['priority', 'labels']) {
      await sql`insert into task_log (workspace_id, task_id, field, was, becomes, at)
        select workspace_id, id, ${field}, 'null', 'null', '2026-12-03T14:05' from tasks`.execute(db);
      await assert.rejects(rollBack(db, MARKS), { message: KEPT });
      await sql`delete from task_log`.execute(db);
    }
    await rollBack(db, MARKS);
  });
}, 120_000);

test('the database itself keeps no other priority and no empty list', async () => {
  await withWorkspace(async (db) => {
    await made(await harborIn(db));
    await assert.rejects(sql`update tasks set priority = 'urgent'`.execute(db), /tasks_priority_check/u);
    await assert.rejects(sql`update tasks set labels = '{}'`.execute(db), /tasks_labels_check/u);
  });
});
