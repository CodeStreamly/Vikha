// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of a workspace's own as its example, or the whole workspace, goes, on a real PostgreSQL: the example's go
 * with everything of theirs, a person's stay and wait for none of those, and no key is ever given again.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { workChanged } from '../../src/domain/changingWork.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makeLinkLine } from '../links.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeSaid, makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { makeMoving, makeStatusAdded, statusCalled } from '../work.ts';
import { makeKey } from '../workspaces.ts';
import { clearExample } from './clearedExample.ts';
import { queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';
import { blocking, changed, linked, made, waitsFor } from './savedTasks.ts';

/** The example's «Harbor» with this many tasks and one under the first, and a person's «Pier», empty; the tasks' store. */
async function planted(db: Kysely<Database>, id: string, many = 2): Promise<DbTasks> {
  const scope = scopeFor(id);
  await startWork({ db, scope });
  const projects = new DbProjects(db, scope);
  await projects.add(() => ({ project: makeHarbor(), step: makeMade('Set up') }), null);
  const pier = makeHarbor({ id: 'pier', name: 'Pier' });
  await projects.add(() => ({ project: pier, step: makeMade('Ours') }), null);
  const store = new DbTasks(db, scope);
  for (let nth = 0; nth < many; nth += 1) await made(store);
  await made(store, makeTaskAdding({ kind: 'subtask', parent: 'ACME-1' }));
  await store.say(makeSaid());
  await changed(store, 'ACME-1', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
  return store;
}

/** How many rows of the tasks the database keeps, table by table. */
async function rowsLeft(db: Kysely<Database>): Promise<string | undefined> {
  const { rows } = await sql<{ left: string }>`SELECT concat_ws(',', (SELECT count(*) FROM tasks),
    (SELECT count(*) FROM task_keys), (SELECT count(*) FROM kept_links), (SELECT count(*) FROM task_log),
    (SELECT count(*) FROM task_comments), (SELECT count(*) FROM task_numbers)) AS left`.execute(db);
  return rows[0]?.left;
}

test('the example’s tasks go with all of theirs, a person’s waits for none of them, and no key is given again', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const store = await planted(db, acme);
    await blocking(store, await made(store, makeTaskAdding({ project: 'pier' })), ['ACME-1', 'AC-1']);
    await clearExample(db, acme);
    const { tasks, links } = await store.all();
    assert.deepEqual(
      [tasks.map(({ key, draft }) => [key, draft.project]), links.map(({ from, to }) => [from, to])],
      [[['ACME-4', 'pier']], [['AC-1', 'ACME-4']]],
    );
    assert.equal(await rowsLeft(db), '1,1,1,0,0,1');
    assert.equal(await made(store, makeTaskAdding({ project: 'pier' })), 'ACME-5');
  });
});

test('a link with a task of the example goes, and the history of the one that stays says where that one stood last', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const store = await planted(db, acme);
    await made(store, makeTaskAdding({ project: 'pier' }));
    await linked(store, { kind: 'related', from: 'ACME-4', to: 'ACME-1' });
    await sql`UPDATE task_log SET stood = '{"type":"task","project":"elsewhere"}' WHERE field = 'link'`.execute(db);
    await clearExample(db, acme);
    const { tasks, links } = await store.all();
    const lines = tasks.flatMap(({ history }) => history.filter(({ field }) => field === 'link'));
    const told = { kind: 'related', to: 'ACME-1', stood: { type: 'task', project: 'harbor' } };
    assert.deepEqual([links, lines.map((line) => ({ ...line, link: 'link-1' }))], [[], [makeLinkLine(told)]]);
  });
});

test('the example’s status a person’s task stands in stays, and goes with an example nobody used', async () => {
  await withMigrated(async (db) => {
    const ids = await twoWorkspaces(db);
    const why = { by: makeEmail(), comment: 'Set up', moving: makeMoving(), isExample: true };
    const left: number[] = [];
    for (const [nth, id] of ids.entries()) {
      const [store, lists] = [await planted(db, id), new DbWork(db, scopeFor(id))];
      const added = await lists.change((held, key) => workChanged(held, makeStatusAdded(), key), why);
      const [project, state] = [['pier', 'harbor'][nth] ?? '', statusCalled(added, 'Testing').id];
      await made(store, makeTaskAdding({ project, state }));
      await clearExample(db, id);
      left.push((await lists.read()).statuses.filter(({ name }) => name === 'Testing').length);
    }
    assert.deepEqual(left, [1, 0]);
  });
});

test('an example of two tasks and one of five go in the same number of queries', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await planted(db, acme, 1);
    await planted(db, lumen, 4);
    const few = await queriesOf(db, (counting) => clearExample(counting, acme));
    assert.equal(await queriesOf(db, (counting) => clearExample(counting, lumen)), few);
    assert.equal(await rowsLeft(db), '0,0,0,0,0,2');
  });
});

test('the example goes once a save of a project before it is over, so neither waits for the other for good', async () => {
  await withWorkspace(async (db, _, id) => {
    await planted(db, id);
    assert.equal(await waitsFor(db, 'projects', () => clearExample(db, id)), true);
    assert.equal(await rowsLeft(db), '0,0,0,0,0,1');
  });
});

test('a workspace deleted takes its tasks and their counter along, and another’s stay', async () => {
  await withMigrated(async (db) => {
    const ids = await twoWorkspaces(db);
    for (const id of ids) await planted(db, id);
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(ids[0]);
    assert.equal(await rowsLeft(db), '3,3,0,1,1,1');
  });
});
