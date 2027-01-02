// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of the lists that moves more tasks than one statement can name, saves that wait for one another, and comments
 * on tasks as they are kept at that moment, on a real PostgreSQL (#28).
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import pg from 'pg';
import { test, vi } from 'vitest';
import { z } from 'zod';
import { USUAL_WORK } from '@vikha/domain';
import { workChanged } from '../../src/domain/changingWork.ts';
import { TaskUnseenError } from '../../src/domain/taskRefusals.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import { makeSaid, makeTaskAdding, makeTaskChanging, NOW } from '../ownTasks.ts';
import { makeMoving, makeStatusRemoved, statusCalled } from '../work.ts';
import { COPY_WORKSPACE, withMigrated, withWorkspace } from './databases.ts';
import { blocking, changed, harborIn, made, multiplied, waitsFor } from './savedTasks.ts';

/** More tasks than the 65,535 parameters of one statement can name whole. */
const MANY = 2500;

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
    await blocking(store, await made(store, makeTaskAdding({ state: 'review' })), ['AC-1']);
    await multiplied(db, MANY);
    const change = makeStatusRemoved(statusCalled(USUAL_WORK, 'review'), 'done');
    const why = { by: makeEmail(), comment: 'merged', moving: makeMoving() };
    const lists = new DbWork(db, COPY_WORKSPACE);
    const most = await mostNamed(() => lists.change((held, id) => workChanged(held, change, id), why));
    assert.ok(most > 0 && most <= 65_535, `${String(most)} parameters`);
    const { tasks, links } = await store.all();
    const kept = tasks.filter(({ draft, history }) => draft.state === 'done' && history.length === 1);
    assert.deepEqual([tasks.length, kept.length, links.length], [MANY, MANY, MANY]);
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
    const kept = await store.say(makeSaid({ to: 'nobody’s' }));
    const [task] = (await store.all()).tasks;
    assert.deepEqual(
      task?.comments.map(({ id, text, to = null }) => [{ key: task.key, id, to }, text]),
      [[kept, 'Hi']],
    );
    assert.equal(kept.key, 'OTHER-1');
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
