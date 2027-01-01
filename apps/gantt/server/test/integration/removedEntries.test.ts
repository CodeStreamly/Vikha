// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A status, a type or a priority removed over the tasks a person was shown, on a real PostgreSQL: the tasks moved each
 * its own way in one step with the list, and nothing kept when other tasks have it by then (#821).
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES, type TasksShown } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { AnswersLackingError } from '../../src/domain/answeredTasks.ts';
import { prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { workChanged } from '../../src/domain/changingWork.ts';
import { ListChangedError } from '../../src/domain/conflict.ts';
import type { KeptWork } from '../../src/domain/keptWork.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import type { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { makePriorityRemoved } from '../priorities.ts';
import { makeMoving, makeStatusRemoved, makeTypeAdded, statusCalled, typeCalled } from '../work.ts';
import { COPY_WORKSPACE, queriesOf, withWorkspace } from './databases.ts';
import { harborIn, made, multiplied } from './savedTasks.ts';

/** Who removes it, and why. */
const WHY = { by: makeEmail(), comment: 'merged', moving: makeMoving() };

/** `review` removed, its tasks going to `progress`, over the tasks shown. */
function reviewGone(db: Kysely<Database>, shown: TasksShown): Promise<KeptWork> {
  const store = new DbWork(db, COPY_WORKSPACE);
  return store.change((held, id) => {
    const asked = { ...makeStatusRemoved(statusCalled(held, 'review'), 'progress'), ...shown };
    return workChanged(held, asked, id);
  }, WHY);
}

/** Where each task stands, and how many lines its history has. */
async function stood(store: DbTasks): Promise<unknown> {
  const { tasks } = await store.all();
  return Object.fromEntries(tasks.map(({ key, draft, history }) => [key, [draft.state, history.length]]));
}

/** The lines the workspace's history has. */
async function linesIn(db: Kysely<Database>): Promise<number> {
  return (await sql`SELECT summary FROM workspace_log`.execute(db)).rows.length;
}

test('#821 AC2 AC5: the tasks of a removed status go each its own way, and a type goes through what took its place', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    const lists = new DbWork(db, COPY_WORKSPACE);
    const type = makeTypeAdded({ statuses: ['todo', 'review', 'done'] });
    await lists.change((held, id) => workChanged(held, type, id), WHY);
    for (const state of ['review', 'review', 'todo']) await made(tasks, makeTaskAdding({ state }));
    const work = await reviewGone(db, { each: { 'ACME-2': { to: 'done' } }, seen: ['ACME-1', 'ACME-2'] });
    assert.deepEqual(typeCalled(work, 'Research').statuses, ['todo', 'progress', 'done']);
    assert.deepEqual(await stood(tasks), { 'ACME-1': ['progress', 1], 'ACME-2': ['done', 1], 'ACME-3': ['todo', 0] });
  });
});

test('#821 AC6: a task that came to the status after the list was shown holds the removal back, and nothing is kept', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    for (const state of ['review', 'review']) await made(tasks, makeTaskAdding({ state }));
    await assert.rejects(reviewGone(db, { seen: ['ACME-1'] }), ListChangedError);
    const { statuses } = await new DbWork(db, COPY_WORKSPACE).read();
    assert.ok(statuses.some(({ id }) => id === 'review'));
    assert.deepEqual(
      [await stood(tasks), await linesIn(db)],
      [{ 'ACME-1': ['review', 0], 'ACME-2': ['review', 0] }, 0],
    );
  });
});

test('#821 AC4 AC5: the tasks of a removed priority get each its own, or none when one has nowhere to go', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    for (const priority of ['high', 'high']) await made(tasks, makeTaskAdding({ priority }));
    await sql`INSERT INTO project_priorities (workspace_id, project, priority, is_first)
      VALUES (${COPY_WORKSPACE}, 'harbor', 'low', true), (${COPY_WORKSPACE}, 'harbor', 'high', false)`.execute(db);
    const was = USUAL_PRIORITIES.priorities[0] ?? assert.fail('no priority');
    const [store, seen] = [new DbWork(db, COPY_WORKSPACE), ['ACME-1', 'ACME-2']];
    const removal = (to: string): Promise<KeptWork> => {
      const asked = makePriorityRemoved({ ...{ was, to: 'low' }, each: { 'ACME-2': { to } }, seen });
      return store.rank((held, id) => prioritiesChanged(held, asked, id), WHY);
    };
    await assert.rejects(removal('normal'), new AnswersLackingError(['ACME-2']));
    assert.deepEqual([(await store.read()).priorities, await linesIn(db)], [USUAL_PRIORITIES.priorities, 0]);
    const { choices } = await removal('low');
    assert.deepEqual([...choices], [['harbor', { ids: ['low'], first: 'low', notes: {} }]]);
  });
});

test('#821: a removal over the tasks shown takes as many queries over two tasks as over twenty', async () => {
  const counted = (many: number): Promise<number> =>
    withWorkspace(async (db) => {
      const tasks = await harborIn(db);
      await made(tasks, makeTaskAdding({ state: 'review' }));
      await multiplied(db, many);
      const seen = (await tasks.all()).tasks.map(({ key }) => key);
      const each = Object.fromEntries(seen.slice(1).map((key) => [key, { to: 'done' }]));
      return queriesOf(db, (over) => reviewGone(over, { each, seen }));
    });
  assert.equal(await counted(20), await counted(2));
});
