// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the store of the statuses and types asks the database: the lists read in one statement, a change made under the
 * workspace's lock and written as its difference alone, each kind of row in one statement of the workspace's own.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/work.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { WorkAsked, WorkLists } from '@vikha/domain';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import { workChanged } from '../../src/domain/changingWork.ts';
import { NO_WORKSPACE, RefusedError } from '../../src/domain/recording.ts';
import { dropExampleWork } from '../../src/infrastructure/database/exampleWork.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { scriptedDatabase, upToWhere } from '../scriptedDatabase.ts';
import {
  makeMoving,
  makeStatusAdded,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  makeTypeEdited,
  makeTypeRemoved,
  makeWorkStatus,
  makeWorkType,
} from '../work.ts';

/** The workspace the lists are of. */
const ACME = randomUUID();

/** Its lists: two statuses it started with and one of its own, out of the order shown, and two types. */
function makeHeld(): WorkLists {
  return {
    statuses: [{ id: 'done', name: null, means: 'done' }, { id: 'todo', name: null, means: 'todo' }, makeWorkStatus()],
    types: [
      { id: 'bug', name: null, level: 'task', statuses: null },
      makeWorkType({ statuses: ['todo', 'own-status', 'done'] }),
    ],
  };
}

/** The entry as the database answers it: the id of its row, its own where it has no word, and its place. */
function rowed(entry: { readonly id: string }, position: number, isExample: boolean): object {
  const key = entry.id.startsWith('own-') ? entry.id : `row-${entry.id}`;
  return { ...entry, key, position: position + 3, isExample };
}

/** The rows of what each task stands in and has: no task. */
const NOWHERE: UnknownRow[] = [];

/** The store over a database that holds these lists, their own entries the example's or not, and what it was asked. */
function makeStore(held = makeHeld(), { isKept = true, isExample = false, stands = NOWHERE } = {}) {
  const row = (entry: { readonly id: string }, at: number): object =>
    rowed(entry, at, isExample && entry.id.startsWith('own-'));
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('AS statuses')) {
      return [{ statuses: held.statuses.map(row), types: held.types.map(row), priorities: [], choices: [] }];
    }
    if (text.includes('from "tasks"')) return stands;
    return isKept && text.includes('FROM workspaces') ? [{ id: ACME }] : [];
  });
  const at = { db, scope: scopeFor(ACME) };
  const steps = (): string[] => asked.map(({ text }) => /^\w+ (?:into |FROM )?\S+/u.exec(text)?.[0] ?? text);
  return { store: new DbWork(db, at.scope), at, asked, steps };
}

/** What the store writes for this change: each statement that writes, by its start, with its values but the ids of lines. */
async function written(ask: WorkAsked, { store, asked } = makeStore()): Promise<unknown[]> {
  await store.change((held) => workChanged(held, ask, 'own-new'), { by: 'pat', comment: 'why', moving: makeMoving() });
  return asked
    .filter(({ text }) => text.includes('task_') && !/^(?:select|with kept)/iu.test(text))
    .map(({ text, values }) => [/^\w+ \w+ "\w+"/u.exec(text)?.[0], values.filter((value) => value !== ACME)]);
}

test('the lists are read in one statement, in the order shown', async () => {
  const { store, asked } = makeStore();
  const { statuses, types } = await store.read();
  assert.deepEqual(
    [statuses, types, asked.length],
    [[...makeHeld().statuses.slice(1), makeHeld().statuses[0]], makeHeld().types, 1],
  );
});

test('a change waits its turn, is made to what is held, and is told in the history and to the open pages', async () => {
  const { store, asked, steps } = makeStore();
  const why = { by: 'pat', comment: 'agreed', moving: makeMoving() };
  const answered = await store.change((held, id) => workChanged(held, makeStatusAdded({ name: 'New' }), id), why);
  assert.deepEqual(steps(), [
    'SELECT id',
    "SELECT pg_advisory_xact_lock(hashtext('work'),",
    'SELECT (SELECT',
    'insert into "task_statuses"',
    'insert into "workspace_log"',
    'SELECT (SELECT',
    'WITH told',
  ]);
  assert.deepEqual(
    [asked[1]?.values, asked[4]?.values],
    [[ACME], [ACME, 'pat', 'workspace.edit', 'Added the status «New»', 'agreed']],
  );
  assert.deepEqual(answered, await store.read());
});

test('an added entry stands last in its list, a type with the rows of its statuses', async () => {
  const [status, type] = [
    await written(makeStatusAdded({ name: 'New' })),
    await written(makeTypeAdded({ name: 'Idea', statuses: ['todo', 'own-status', 'done'] })),
  ];
  assert.deepEqual(status, [['insert into "task_statuses"', ['own-new', 6, null, false, 'New', 'review']]]);
  assert.deepEqual(type, [
    ['DELETE FROM "task_type_statuses"', [['own-new']]],
    ['insert into "task_types"', ['own-new', 5, null, false, 'Idea', 'task', false]],
    ['insert into "task_type_statuses"', ['own-new', 'row-todo', 'own-new', 'own-status', 'own-new', 'row-done']],
  ]);
});

test('a changed entry is written over its own row and in its place, with the word it is known by', async () => {
  const [todo, bug] = [makeHeld().statuses[1], makeHeld().types[0]];
  assert.ok(todo !== undefined && bug !== undefined);
  assert.deepEqual(await written(makeStatusEdited(todo, { name: 'Next' })), [
    ['insert into "task_statuses"', ['row-todo', 4, 'todo', false, 'Next', 'todo']],
  ]);
  assert.deepEqual(await written(makeTypeEdited(bug, { name: 'Defect' })), [
    ['DELETE FROM "task_type_statuses"', [['row-bug']]],
    ['insert into "task_types"', ['row-bug', 3, 'bug', false, 'Defect', 'task', true]],
  ]);
});

test('what is written over a row is all that may change in it, and when: never its word, its place or its level', async () => {
  const { store, asked } = makeStore();
  const [todo, bug] = [makeHeld().statuses[1], makeHeld().types[0]];
  assert.ok(todo !== undefined && bug !== undefined);
  const why = { by: 'pat', comment: '', moving: makeMoving() };
  await store.change((held) => workChanged(held, makeStatusEdited(todo, { name: 'Next' }), 'unused'), why);
  await store.change((held) => workChanged(held, makeTypeEdited(bug, { name: 'Defect' }), 'unused'), why);
  assert.deepEqual(
    asked.flatMap(({ text }) => / on conflict .+$/u.exec(text) ?? []),
    [
      ' on conflict ("id") do update set "name" = "excluded"."name", "means" = "excluded"."means", "is_example" = "excluded"."is_example", "updated_at" = now()',
      ' on conflict ("id") do update set "name" = "excluded"."name", "takes_every_status" = "excluded"."takes_every_status", "is_example" = "excluded"."is_example", "updated_at" = now()',
    ],
  );
});

test('a removed status is taken off the types first, and a removed type goes with what it went through', async () => {
  const type = makeWorkType({ statuses: ['todo', 'own-status', 'done'] });
  assert.deepEqual(await written(makeStatusRemoved(makeWorkStatus())), [
    ['DELETE FROM "task_type_statuses"', [['own-type']]],
    ['DELETE FROM "task_statuses"', [['own-status']]],
    ['insert into "task_types"', ['own-type', 4, null, false, 'Research', 'task', false]],
    ['insert into "task_type_statuses"', ['own-type', 'row-todo', 'own-type', 'row-done']],
  ]);
  assert.deepEqual(await written(makeTypeRemoved(type)), [['DELETE FROM "task_types"', [['own-type']]]]);
});

test('the first entry of an empty list is in the first place', async () => {
  const { at, asked } = makeStore({ statuses: [], types: [] });
  const store = new DbWork(at.db, at.scope);
  await store.change((held, id) => workChanged(held, makeStatusAdded(), id), {
    by: 'pat',
    comment: '',
    moving: makeMoving(),
  });
  const values = asked.find(({ text }) => text.startsWith('insert into "task_statuses"'))?.values;
  assert.deepEqual(values?.slice(2), [0, null, false, 'Testing', 'review']);
});

test('a copy that holds no workspace is told so, and nothing is read or written', async () => {
  const { store, steps } = makeStore(makeHeld(), { isKept: false });
  const change = store.change((held) => ({ work: held, summary: '', about: '' }), {
    by: 'pat',
    comment: '',
    moving: makeMoving(),
  });
  await assert.rejects(change, new RefusedError(NO_WORKSPACE));
  assert.deepEqual(steps(), ['SELECT id']);
});

test('a workspace made starts with the usual lists, each entry by its word and in its place', async () => {
  const { at, asked, steps } = makeStore();
  await startWork(at);
  assert.deepEqual(steps(), ['insert into "task_statuses"', 'insert into "task_types"']);
  const own = asked.map(({ values }) => values.filter((value) => value !== ACME));
  assert.deepEqual(own, [
    [
      ...['todo', 0, 'todo', 'progress', 1, 'progress', 'review', 2, 'review'],
      ...['blocked', 3, 'blocked', 'done', 4, 'done', 'canceled', 5, 'canceled'],
    ],
    [
      ...['epic', 0, 'over', true, 'story', 1, 'task', true, 'task', 2, 'task', true],
      ...['bug', 3, 'task', true, 'subtask', 4, 'sub', true],
    ],
  ]);
});

test('a save that changes nothing writes no row and no line, and answers the lists as held', async () => {
  const { store, steps } = makeStore();
  const { statuses, ...type } = makeWorkType({ statuses: ['done', 'todo', 'own-status'] });
  const save = makeTypeEdited({ statuses, ...type }, {});
  const answered = await store.change((held) => workChanged(held, save, 'unused'), {
    by: 'pat',
    comment: 'why',
    moving: makeMoving(),
  });
  assert.deepEqual(answered, await makeStore().store.read());
  assert.deepEqual(steps(), [
    ...['SELECT id', "SELECT pg_advisory_xact_lock(hashtext('work'),", 'SELECT (SELECT'],
    'WITH told',
  ]);
});

test('what the example adds is marked as its own, and a person’s edit makes it theirs', async () => {
  const { store, asked } = makeStore();
  const example = { by: 'pat', comment: '', moving: makeMoving(), isExample: true };
  await store.change((held, id) => workChanged(held, makeStatusAdded({ name: 'New' }), id), example);
  const values = asked.find(({ text }) => text.startsWith('insert into "task_statuses"'))?.values;
  assert.deepEqual(values?.slice(2), [6, null, true, 'New', 'review']);
  const edited = await written(
    makeStatusEdited(makeWorkStatus(), { name: 'QA' }),
    makeStore(makeHeld(), { isExample: true }),
  );
  assert.deepEqual(edited, [['insert into "task_statuses"', ['own-status', 5, null, false, 'QA', 'review']]]);
});

test('a type of the example that only lost a removed status is still the example’s', async () => {
  const removing = makeStatusRemoved(makeWorkStatus());
  const steps = await written(removing, makeStore(makeHeld(), { isExample: true }));
  assert.deepEqual(steps[2], ['insert into "task_types"', ['own-type', 4, null, true, 'Research', 'task', false]]);
});

test('what the example added is taken off the lists in turn, its types first, and nothing when it added none', async () => {
  const [there, away] = [makeStore(makeHeld(), { isExample: true }), makeStore()];
  await dropExampleWork(there.at);
  await dropExampleWork(away.at);
  const read = ["SELECT pg_advisory_xact_lock(hashtext('work'),", 'SELECT (SELECT'];
  const gone = ['DELETE FROM "task_types"', 'DELETE FROM "task_statuses"'];
  assert.deepEqual([there.steps(), away.steps()], [[...read, 'select distinct', ...gone], read]);
  assert.deepEqual(
    there.asked.slice(3).map(({ values }) => values),
    [
      [ACME, ['own-type']],
      [ACME, ['own-status']],
    ],
  );
});

test('the example’s status or type that a task stands in stays, the statuses such a type goes through too, asked of the database with no task read', async () => {
  const stands = (type: string, status: string): UnknownRow[] => [
    { task_type_id: type, task_status_id: status, priority: null },
  ];
  const [inStatus, inType] = [stands('row-bug', 'own-status'), stands('own-type', 'row-todo')];
  const droppedBy = async (rows: UnknownRow[]): Promise<unknown[]> => {
    const { at, asked } = makeStore(makeHeld(), { isExample: true, stands: rows });
    await dropExampleWork(at);
    return upToWhere(asked.slice(2));
  };
  const stood = 'select distinct "task_type_id", "task_status_id", "priority" from "tasks"';
  assert.deepEqual(await droppedBy(inStatus), [
    [stood, [ACME]],
    ['DELETE FROM "task_types"', [ACME, ['own-type']]],
  ]);
  assert.deepEqual(await droppedBy(inType), [[stood, [ACME]]]);
});
