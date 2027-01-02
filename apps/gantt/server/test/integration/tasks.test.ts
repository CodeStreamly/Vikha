// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha on a real PostgreSQL: made under the workspace's own keys, read back whole, changed with their
 * histories and commented on, each statement of one workspace alone.
 */
import assert from 'node:assert/strict';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { USUAL_WORK, type WorkLists } from '@vikha/domain';
import { test } from 'vitest';
import type { WorkChanging } from '../../src/application/ports.ts';
import { workChanged } from '../../src/domain/changingWork.ts';
import type { OwnTaskTold } from '../../src/domain/ownTasks.ts';
import { NO_WORKSPACE, RefusedError } from '../../src/domain/recording.ts';
import { TaskRefusedError, TasksLeftError } from '../../src/domain/taskRefusals.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import {
  makeAskedOnce,
  makeHarborDraft,
  makeOwnTask,
  makeSaid,
  makeTaskAdding,
  makeTaskChanging,
  makeTold,
  makeWholeDraft,
  NOW,
} from '../ownTasks.ts';
import {
  makeMoving,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  makeTypeRemoved,
  statusCalled,
  typeCalled,
} from '../work.ts';
import { changed, harborIn, made } from './savedTasks.ts';
import { COPY_WORKSPACE, queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** The one task of the store with this key. */
async function told(store: DbTasks, key: string): Promise<OwnTaskTold> {
  const task = (await store.all()).tasks.find((one) => one.key === key);
  assert.ok(task !== undefined);
  return task;
}

test('AC1: the tasks of a workspace are numbered one after another, each workspace by itself', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [await harborIn(db, scopeFor(acme)), await harborIn(db, scopeFor(lumen))];
    const keys = [await made(ours), await made(ours), await made(theirs, undefined, 'lume'), await made(ours)];
    assert.deepEqual(keys, ['ACME-1', 'ACME-2', 'LUME-1', 'ACME-3']);
    const read = [(await ours.all()).tasks, (await theirs.all()).tasks];
    assert.deepEqual(
      read.map((tasks) => tasks.map(({ key }) => key)),
      [['ACME-1', 'ACME-2', 'ACME-3'], ['LUME-1']],
    );
  });
});

test('AC1: what the keys start with is asked for once, and never changes', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    assert.deepEqual([await made(store), await made(store, undefined, 'other')], ['ACME-1', 'ACME-2']);
  });
});

test('AC6: a project of another workspace, and one its own no longer keeps in Vikha, take no task', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [await harborIn(db, scopeFor(acme)), new DbTasks(db, scopeFor(lumen))];
    await startWork({ db, scope: scopeFor(lumen) });
    await assert.rejects(made(theirs), { field: 'project', kind: 'project' });
    await sql`UPDATE projects SET is_own = false, first_day = NULL, deadline = NULL`.execute(db);
    await assert.rejects(made(ours), { field: 'project', kind: 'project' });
  });
});

test('AC6: a save that is refused keeps nothing and gives its number back', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await assert.rejects(made(store, makeTaskAdding({ title: ' ' })), TaskRefusedError);
    assert.deepEqual([(await store.all()).tasks, await made(store)], [[], 'ACME-1']);
    await assert.rejects(made(store, makeTaskAdding({ kind: 'subtask' })), TaskRefusedError);
    assert.equal(await made(store), 'ACME-2');
  });
});

test('AC1: a task asked for twice with one id is made once, two at the same moment too, and each workspace by itself', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [await harborIn(db, scopeFor(acme)), await harborIn(db, scopeFor(lumen))];
    const once = makeAskedOnce();
    const both = await Promise.all([made(ours, once), made(ours, once)]);
    const [other, again] = [await made(ours), await made(ours, { ...once, comment: 'again' })];
    const elsewhere = [await made(theirs, once), await made(theirs, once)];
    assert.deepEqual([both, again, other, elsewhere], [['ACME-1', 'ACME-1'], 'ACME-1', 'ACME-2', ['ACME-1', 'ACME-1']]);
    const kept = await Promise.all([ours.all(), theirs.all()]);
    assert.deepEqual(
      kept.map(({ tasks }) => tasks.map(({ key, made: { comment } }) => [key, comment])),
      [
        [
          ['ACME-1', null],
          ['ACME-2', null],
        ],
        [['ACME-1', null]],
      ],
    );
    const twice = sql`UPDATE tasks SET asked_as = ${once.id}::uuid WHERE workspace_id = ${acme}::uuid`.execute(db);
    await assert.rejects(twice, /tasks_workspace_id_asked_as_key/u);
  });
});

test('AC2: a task and a sub-task under it are read back with everything their levels keep', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    const full = makeWholeDraft({ owner: null });
    await made(store, { task: full, comment: 'agreed' });
    const sub = {
      ...{ kind: 'subtask', title: 'Form', parent: 'ACME-1', state: 'progress' },
      ...{ estimate: 7.5, remaining: 2.25 },
    };
    await made(store, makeTaskAdding(sub));
    const [task, under] = [await told(store, 'ACME-1'), await told(store, 'ACME-2')];
    const whole = makeOwnTask('ACME-1', { ...full, owner: null, estimate: null, remaining: null });
    const said = { agentsBy: { by: 'pm-1', at: NOW }, made: { by: 'pm-1', at: NOW, comment: 'agreed' } };
    assert.deepEqual(task, makeTold({ ...whole, ...said }, { changedAt: NOW }));
    assert.deepEqual([under.draft, under.estimateAt], [makeHarborDraft(sub), '2026-12-03']);
  });
});

test('AC3: a change keeps a line for each field, a status with what it meant, in the order they were made', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    const key = await made(store);
    const was = makeHarborDraft();
    const first = makeTaskChanging({ due: was.due, title: was.title }, { due: '2026-12-20', title: 'Pay' }, 'agreed');
    await changed(store, key, first);
    const then = makeTaskChanging({ state: 'todo', components: null }, { state: 'review', components: ['till'] });
    await changed(store, key, then);
    const { draft, history } = await told(store, key);
    assert.deepEqual(draft, { ...was, due: '2026-12-20', title: 'Pay', state: 'review', components: ['till'] });
    const [agreed, unsaid] = [
      { by: 'pm-1', at: NOW, comment: 'agreed' },
      { by: 'pm-1', at: NOW, comment: null },
    ];
    assert.deepEqual(history, [
      { field: 'title', from: 'Checkout', to: 'Pay', ...agreed },
      { field: 'due', from: null, to: '2026-12-20', ...agreed },
      { field: 'status', from: 'To Do', to: 'In Review', fromMeans: 'todo', toMeans: 'review', ...unsaid },
      { field: 'components', from: null, to: ['till'], ...unsaid },
    ]);
  });
});

test('AC4: a comment is kept with its author and its time, an answer with the message it answers', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    const key = await made(store);
    const first = await store.say(makeSaid({ text: 'Ready?', at: '2026-12-04T10:00' }));
    const second = await store.say(
      makeSaid({ text: 'Yes', by: 'dev-1', at: '2026-12-04T10:05', to: first.id, agent: 'Agent' }),
    );
    const { comments, changedAt } = await told(store, key);
    assert.deepEqual(
      [first, second],
      [
        { key, id: first.id, to: null },
        { key, id: second.id, to: first.id },
      ],
    );
    assert.deepEqual(comments, [
      { id: first.id, at: '2026-12-04T10:00', by: 'pm-1', text: 'Ready?' },
      { id: second.id, at: '2026-12-04T10:05', by: 'dev-1', agent: 'Agent', text: 'Yes', to: first.id },
    ]);
    assert.equal(changedAt, '2026-12-04T10:05');
  });
});

test('a task changed last when it was edited, or when its status came to mean something else', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeTaskAdding({ state: 'review' }));
    const changedAt: string[] = [];
    const later = async (change: () => Promise<unknown>): Promise<void> => {
      await sql`UPDATE tasks SET made_at = '2026-12-01T09:00', changed_at = '2026-12-01T09:00'`.execute(db);
      await change();
      changedAt.push((await told(store, 'ACME-1')).changedAt);
    };
    await later(() => changed(store, 'ACME-1', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' })));
    const finished = makeStatusEdited(statusCalled(USUAL_WORK, 'review'), { means: 'done' });
    const why = { by: makeEmail(), comment: '', moving: makeMoving() };
    await later(() => new DbWork(db, COPY_WORKSPACE).change((held, key) => workChanged(held, finished, key), why));
    assert.deepEqual(changedAt, [NOW, makeMoving().at]);
  });
});

test('AC7: a key the task had is read as one that leads to it, and is never given to another', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, makeAskedOnce());
    await sql`UPDATE task_keys SET is_present = false`.execute(db);
    await sql`INSERT INTO task_keys (workspace_id, task_id, task_key, is_present)
      SELECT workspace_id, task_id, 'OTHER-1', true FROM task_keys`.execute(db);
    const [task] = (await store.all()).tasks;
    assert.deepEqual([task?.key, task?.formerKeys], ['OTHER-1', ['ACME-1']]);
    assert.equal(await made(store, makeAskedOnce()), 'OTHER-1');
    await sql`UPDATE task_keys SET is_present = false`.execute(db);
    await sql`UPDATE task_keys SET is_present = true WHERE task_key = 'ACME-1'`.execute(db);
    const [back] = (await store.all()).tasks;
    assert.deepEqual([back?.key, back?.formerKeys], ['ACME-1', ['ACME-1', 'OTHER-1']]);
  });
});

test('a workspace’s tasks are read with one query a table, however many there are', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    const reading = (kept: Kysely<Database>): Promise<unknown> => new DbTasks(kept, COPY_WORKSPACE).all();
    const few = await queriesOf(db, reading);
    for (const title of ['Two', 'Three', 'Four']) await made(store, makeTaskAdding({ title }));
    assert.deepEqual(await queriesOf(db, reading), few);
  });
});

test('a copy that holds no workspace is told so, and nothing is kept', async () => {
  await withMigrated(async (db) => {
    await assert.rejects(made(new DbTasks(db, COPY_WORKSPACE)), new RefusedError(NO_WORKSPACE));
  });
});

/** Remove the status called so, its tasks going to the other when one is said. */
function removing(db: Kysely<Database>, state: string, to: string | null): Promise<WorkLists> {
  const why = { by: makeEmail(), comment: 'merged', moving: makeMoving() };
  const change: WorkChanging = (held, id) => workChanged(held, makeStatusRemoved(statusCalled(held, state), to), id);
  return new DbWork(db, COPY_WORKSPACE).change(change, why);
}

test('#241 AC4: a status with tasks is removed only with a place for them, and they go there with their lines', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    for (const state of ['review', 'review', 'todo']) await made(store, makeTaskAdding({ state }));
    await assert.rejects(removing(db, 'review', null), new TasksLeftError(2));
    assert.ok((await store.all()).work.statuses.some(({ id }) => id === 'review'));
    await removing(db, 'review', 'done');
    const { tasks, work } = await store.all();
    assert.equal(
      work.statuses.some(({ id }) => id === 'review'),
      false,
    );
    const status = { from: 'In Review', to: 'Done', fromMeans: 'review', toMeans: 'done' };
    const line = { field: 'status', ...status, by: 'pm-1', at: NOW, comment: 'merged' };
    assert.deepEqual(
      tasks.map(({ draft, closed, history }) => [draft.state, closed, history]),
      [
        ['done', '2026-12-03', [line]],
        ['done', '2026-12-03', [line]],
        ['todo', null, []],
      ],
    );
  });
});

test('#241 AC4: a type removed gives its tasks another, in the one status nearest to theirs', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    const lists = new DbWork(db, COPY_WORKSPACE);
    const why = { by: makeEmail(), comment: '', moving: makeMoving() };
    const statuses = ['todo', 'progress', 'done'];
    const added = await lists.change((held, id) => workChanged(held, makeTypeAdded({ statuses }), id), why);
    const to = typeCalled(added, 'Research').id;
    await made(store, makeTaskAdding({ kind: 'bug', state: 'review' }));
    await lists.change((held, id) => workChanged(held, makeTypeRemoved(typeCalled(held, 'bug'), to), id), why);
    const [task] = (await store.all()).tasks;
    assert.deepEqual([task?.draft.kind, task?.draft.state, task?.history.length], [to, 'progress', 2]);
  });
});
