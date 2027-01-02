// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The keys of the tasks of a project on a real PostgreSQL: numbered by the project's own, numbered anew with it in one
 * save, and taken in another project by a task sent there; and the migration that keeps a counter a start (#816).
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { ChangedProject } from '../../src/domain/changingProjects.ts';
import type { StartHeld } from '../../src/domain/projectKeys.ts';
import type { KnownProject } from '../../src/domain/projects.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { makeProjectStep } from '../projects.ts';
import {
  COPY_WORKSPACE,
  newerThan,
  queriesOf,
  rollBack,
  rollBackThrough,
  runFile,
  withWorkspace,
} from './databases.ts';
import { blocking, changed, harborIn, made, waitsFor } from './savedTasks.ts';

/** The migration that keeps a counter a start. */
const NUMBERS = '20261227184114_task_numbers_by_project.sql';

/** The stores of a workspace that keeps «Harbor», numbered by `VH`. */
async function keyedIn(db: Kysely<Database>): Promise<{ projects: DbProjects; tasks: DbTasks }> {
  await startWork({ db, scope: COPY_WORKSPACE });
  const projects = new DbProjects(db, COPY_WORKSPACE);
  await projects.add(() => ({ project: makeHarbor({ code: 'VH' }), step: makeMade() }), null);
  return { projects, tasks: new DbTasks(db, COPY_WORKSPACE) };
}

/** Give «Harbor» this key, its history this long; the starts its save was given. */
async function rekeyed(projects: DbProjects, code: string, seen: number): Promise<readonly StartHeld[]> {
  let given: readonly StartHeld[] = [];
  await projects.change({ id: 'harbor', seen }, (_, starts) => {
    given = starts;
    return { project: makeHarbor({ code }), step: makeProjectStep() };
  });
  return given;
}

/** Every task by the keys it has and had, and what it blocks. */
async function called(tasks: DbTasks): Promise<unknown[]> {
  const all = await tasks.all();
  const blockedBy = (key: string): string[] => all.links.filter(({ to }) => to === key).map(({ from }) => from);
  return all.tasks.map(({ key, formerKeys }) => [key, formerKeys, blockedBy(key)]);
}

test('#816 AC1, AC3: a new key numbers every task anew with what it blocks, and going back gives the numbers back', async () => {
  await withWorkspace(async (db) => {
    const { projects, tasks } = await keyedIn(db);
    assert.deepEqual([await made(tasks), await made(tasks)], ['VH-1', 'VH-2']);
    await blocking(tasks, 'VH-2', ['VH-1']);
    assert.deepEqual(await rekeyed(projects, 'HB', 1), [{ start: 'VH', project: 'harbor' }]);
    assert.deepEqual(await called(tasks), [
      ['HB-1', ['VH-1'], []],
      ['HB-2', ['VH-2'], ['HB-1']],
    ]);
    assert.equal(await made(tasks), 'HB-3');
    await rekeyed(projects, 'VH', 2);
    assert.equal(await made(tasks), 'VH-4');
    assert.deepEqual(await called(tasks), [
      ['VH-1', ['VH-1', 'HB-1'], []],
      ['VH-2', ['VH-2', 'HB-2'], ['VH-1']],
      ['VH-3', ['HB-3'], []],
      ['VH-4', [], []],
    ]);
  });
});

test('#816 AC3: a change refused, or a save that keeps the key, numbers nothing anew', async () => {
  await withWorkspace(async (db) => {
    const { projects, tasks } = await keyedIn(db);
    await made(tasks);
    const refused = projects.change({ id: 'harbor', seen: 1 }, () => {
      throw new RangeError('refused');
    });
    await assert.rejects(refused, { message: 'refused' });
    await rekeyed(projects, 'VH', 1);
    assert.deepEqual(await called(tasks), [['VH-1', [], []]]);
  });
});

test('#816 AC6: a task from before its project had a key keeps its own through any save that leaves the code as it is', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    await made(tasks);
    await sql`UPDATE projects SET code = 'HRBR'`.execute(db);
    const projects = new DbProjects(db, COPY_WORKSPACE);
    const renamed = { project: makeHarbor({ name: 'Harbor site', code: 'HRBR' }), step: makeProjectStep() };
    await projects.change({ id: 'harbor', seen: 1 }, () => renamed);
    assert.deepEqual(await called(tasks), [['ACME-1', [], []]]);
    await rekeyed(projects, 'VH', 2);
    assert.equal(await made(tasks), 'VH-2');
    assert.deepEqual(await called(tasks), [
      ['VH-1', ['ACME-1'], []],
      ['VH-2', [], []],
    ]);
  });
});

test('#816 AC3, AC6: a save of one project numbers no task of another, nor its own while its code stays', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    const projects = new DbProjects(db, COPY_WORKSPACE);
    const pier = (over: Partial<KnownProject> = {}): ChangedProject => ({
      project: makeHarbor({ id: 'pier', name: 'Pier', ...over }),
      step: makeProjectStep(),
    });
    await projects.add(() => pier(), null);
    await made(tasks);
    await made(tasks, makeTaskAdding({ project: 'pier' }));
    await sql`UPDATE projects SET code = 'PR' WHERE project = 'pier'`.execute(db);
    await projects.change({ id: 'pier', seen: 1 }, () => pier({ name: 'Pier side', code: 'PR' }));
    const kept = await called(tasks);
    await projects.change({ id: 'pier', seen: 2 }, () => pier({ code: 'QY' }));
    assert.deepEqual(
      [kept, await called(tasks)],
      [
        [
          ['ACME-1', [], []],
          ['ACME-2', [], []],
        ],
        [
          ['ACME-1', [], []],
          ['QY-2', ['ACME-2'], []],
        ],
      ],
    );
  });
});

test('#816 AC6: a project whose code from before is no key goes on by the workspace’s start', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    await sql`UPDATE projects SET code = 'H-B'`.execute(db);
    assert.equal(await made(tasks), 'ACME-1');
  });
});

test('#816 AC5: a task sent to another project takes its next key there, with the task under it', async () => {
  await withWorkspace(async (db) => {
    const { projects, tasks } = await keyedIn(db);
    const pier = makeHarbor({ id: 'pier', name: 'Pier', code: 'PR' });
    await projects.add(() => ({ project: pier, step: makeMade() }), null);
    await made(tasks, makeTaskAdding({ project: 'pier' }));
    await made(tasks, makeTaskAdding({ kind: 'epic' }));
    await made(tasks, makeTaskAdding({ parent: 'VH-1' }));
    const key = await changed(tasks, 'VH-1', makeTaskChanging({ project: 'harbor' }, { project: 'pier' }));
    assert.deepEqual([key, await made(tasks)], ['PR-2', 'VH-3']);
    const { tasks: now } = await tasks.all();
    assert.deepEqual(
      now.map((task) => [task.key, task.draft.parent, task.formerKeys]),
      [
        ['PR-1', null, []],
        ['PR-2', null, ['VH-1']],
        ['PR-3', 'PR-2', ['VH-2']],
        ['VH-3', null, []],
      ],
    );
  });
});

test('#816 AC6: a project with no key goes on by the workspace’s start beside one that has its own, and a task sent to it keeps its key', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    const pier = makeHarbor({ id: 'pier', name: 'Pier', code: 'PR' });
    await new DbProjects(db, COPY_WORKSPACE).add(() => ({ project: pier, step: makeMade() }), null);
    const keys = [await made(tasks), await made(tasks, makeTaskAdding({ project: 'pier' })), await made(tasks)];
    const sent = await changed(tasks, 'PR-1', makeTaskChanging({ project: 'pier' }, { project: 'harbor' }));
    assert.deepEqual([keys, sent, await made(tasks)], [['ACME-1', 'PR-1', 'ACME-2'], 'PR-1', 'ACME-3']);
  });
});

test('a new key waits for the save of a task before it, and takes as many queries for one task as for twenty', async () => {
  await withWorkspace(async (db) => {
    const { projects, tasks } = await keyedIn(db);
    await made(tasks);
    const counted = (code: string, seen: number): Promise<number> =>
      queriesOf(db, (counting) => rekeyed(new DbProjects(counting, COPY_WORKSPACE), code, seen));
    const one = await counted('HB', 1);
    for (let n = 1; n < 20; n += 1) await made(tasks);
    assert.equal(await counted('HRB', 2), one);
    assert.equal(await waitsFor(db, 'tasks', () => rekeyed(projects, 'VH', 3)), true);
  });
});

test('every counter from before the migration is the workspace’s own start after it, down and up again', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    await made(tasks);
    await rollBackThrough(db, NUMBERS);
    for (const file of [NUMBERS, ...newerThan(NUMBERS).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    const { rows } = await sql`SELECT prefix, next_number, is_shared FROM task_numbers`.execute(db);
    assert.deepEqual([rows, await made(tasks)], [[{ prefix: 'ACME', next_number: 2, is_shared: true }], 'ACME-2']);
  });
}, 120_000);

test('its rollback stops while a project numbers its tasks by a key of its own', async () => {
  await withWorkspace(async (db) => {
    const { tasks } = await keyedIn(db);
    await made(tasks);
    const message = 'task_numbers holds the key of a project; keep this migration while any does';
    await assert.rejects(rollBack(db, NUMBERS), { message });
  });
}, 120_000);
