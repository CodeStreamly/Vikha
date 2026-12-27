// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of the lists that moves more tasks than one statement can name, saves that wait for one another, and comments
 * on tasks as they are kept at that moment, on a real PostgreSQL (#28).
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import pg from 'pg';
import { test, vi } from 'vitest';
import { z } from 'zod';
import { USUAL_WORK } from '@vikha/domain';
import { workChanged } from '../../src/domain/changingWork.ts';
import { TaskUnseenError } from '../../src/domain/taskRefusals.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import { makeSaid, makeTaskAdding, makeTaskChanging, NOW } from '../ownTasks.ts';
import { makeMoving, makeStatusRemoved, statusCalled } from '../work.ts';
import { COPY_WORKSPACE, withMigrated, withWorkspace } from './databases.ts';
import { changed, harborIn, made, waitsFor } from './savedTasks.ts';

/** More tasks than the 65,535 parameters of one statement can name whole. */
const MANY = 2500;

/** As many more tasks as the first one as make this many, each blocking one of the tracker's. */
async function multiplied(db: Kysely<Database>, many: number): Promise<void> {
  await sql`WITH more AS (INSERT INTO tasks (workspace_id, project, task_type_id, task_status_id, title, made_by, made_at,
      changed_at) SELECT workspace_id, project, task_type_id, task_status_id, title, made_by, made_at, changed_at
      FROM tasks, generate_series(2, ${many}::int) RETURNING workspace_id, id),
    keyed AS (INSERT INTO task_keys (workspace_id, task_id, task_key, is_present)
      SELECT workspace_id, id, 'ACME-' || (row_number() OVER () + 1), true FROM more)
    INSERT INTO task_links (workspace_id, task_id, blocks_key, position) SELECT workspace_id, id, 'AC-1', 0 FROM more`.execute(
    db,
  );
}

/** How many parameters the longest statement had while the call ran. */
async function mostNamed(call: () => Promise<unknown>): Promise<number> {
  const asked = vi.spyOn(pg.Client.prototype, 'query');
  try {
    await call();
    const values = z.array(z.unknown()).catch([]);
    return Math.max(...asked.mock.calls.map((call: readonly unknown[]) => values.parse(call[1]).length));
  } finally {
    asked.mockRestore();
  }
}

test('a status removed moves thousands of tasks with their lines, no statement over what PostgreSQL takes', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ state: 'review', blocks: ['AC-1'] }));
    await multiplied(db, MANY);
    const change = makeStatusRemoved(statusCalled(USUAL_WORK, 'review'), 'done');
    const why = { by: makeEmail(), comment: 'merged', moving: makeMoving() };
    const lists = new DbWork(db, COPY_WORKSPACE);
    const most = await mostNamed(() => lists.change((held, id) => workChanged(held, change, id), why));
    assert.ok(most <= 65_535, `${String(most)} parameters`);
    const { tasks } = await store.all();
    const kept = tasks.filter(
      ({ draft, history }) => draft.state === 'done' && draft.blocks.join(',') === 'AC-1' && history.length === 1,
    );
    assert.deepEqual([tasks.length, kept.length], [MANY, MANY]);
  });
}, 60_000);

test('a save waits for the save of a task before it and for a change of the lists, and for nothing else', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    const waited = [
      await waitsFor(db, 'tasks', () => made(store)),
      await waitsFor(db, 'work', () => made(store)),
      await waitsFor(db, 'projects', () => made(store)),
    ];
    assert.deepEqual([waited, (await store.all()).tasks.length], [[true, true, false], 3]);
  });
});

test('AC4: a comment on a task or in a workspace gone meanwhile is told as on one there is none of', async () => {
  await withMigrated(async (db) => {
    await assert.rejects(new DbTasks(db, COPY_WORKSPACE).say(makeSaid()), new TaskUnseenError('ACME-1'));
  });
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await assert.rejects(store.say(makeSaid()), new TaskUnseenError('ACME-1'));
  });
});

test('AC4: a comment by a key the task had is kept on it, an answer to nobody’s message starting a thread', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    await sql`UPDATE task_keys SET is_present = false`.execute(db);
    await sql`INSERT INTO task_keys (workspace_id, task_id, task_key, is_present)
      SELECT workspace_id, task_id, 'OTHER-1', true FROM task_keys`.execute(db);
    assert.equal(await store.say(makeSaid({ to: 'nobody’s' })), 'OTHER-1');
    const [task] = (await store.all()).tasks;
    assert.deepEqual(
      task?.comments.map(({ text, to }) => [text, to]),
      [['Hi', undefined]],
    );
  });
});

test('a task changed last never goes back, when one who began earlier saves later', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    await store.say(makeSaid({ at: '2026-12-04T10:00' }));
    await changed(store, 'ACME-1', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
    await store.say(makeSaid({ at: NOW }));
    const [task] = (await store.all()).tasks;
    assert.deepEqual([task?.draft.title, task?.changedAt], ['Pay', '2026-12-04T10:00']);
  });
});
