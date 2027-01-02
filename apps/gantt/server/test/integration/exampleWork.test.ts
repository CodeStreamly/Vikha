// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses, types and priorities the example added, deleted with it on a real PostgreSQL: its own go, types before
 * statuses, and whatever a person added or changed stays, by whatever name, with the statuses their types go through.
 */
import assert from 'node:assert/strict';
import type { PriorityAsked, WorkAdding, WorkAsked, WorkLists, WorkPriorities, WorkPriority } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import { prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { workChanged } from '../../src/domain/changingWork.ts';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { dropExampleWork } from '../../src/infrastructure/database/exampleWork.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import { makePriority, makePriorityAdded, makePriorityEdited, makePriorityMoved } from '../priorities.ts';
import {
  makeMoving,
  makeStatusAdded,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  statusCalled,
} from '../work.ts';
import { bytesCounted } from './bytesRead.ts';
import { clearExample } from './clearedExample.ts';
import { COPY_WORKSPACE, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';
import { described, harborIn, made, multiplied } from './savedTasks.ts';

/** How many bytes the database sends while a call runs. */
const bytesOf = bytesCounted();

/** Asks for a change of the lists held at that moment. */
type Asking = (held: WorkLists) => WorkAsked;

/** The statuses and types the workspace starts with, those its example added, then what a person changed. */
async function plantWork(
  db: Kysely<Database>,
  id: string,
  added: readonly WorkAdding[],
  own: Asking[] = [],
): Promise<void> {
  const [scope, why] = [scopeFor(id), { by: makeEmail(), comment: 'Set up', moving: makeMoving() }];
  await startWork({ db, scope });
  const store = new DbWork(db, scope);
  for (const one of added) await store.change((held, key) => workChanged(held, one, key), { ...why, isExample: true });
  for (const ask of own) await store.change((held, key) => workChanged(held, ask(held), key), why);
}

/** The names left in Acme's lists once its example went: what the example added, then what a person changed. */
function workLeft(added: readonly WorkAdding[], own: Asking[]): Promise<string[]> {
  return withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantWork(db, acme, added, own);
    await clearExample(db, acme);
    return ownWork(db, acme);
  });
}

/** The names of the statuses and types the workspace added. */
async function ownWork(db: Kysely<Database>, id: string): Promise<string[]> {
  const { statuses, types } = await new DbWork(db, scopeFor(id)).read();
  return [...statuses, ...types].flatMap(({ name }) => name ?? []);
}

test('the status and the type the example added go, and a person’s own stay in the workspace’s lists', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const own = makeStatusAdded({ name: 'Ours' });
    await plantWork(db, acme, [makeStatusAdded(), makeTypeAdded({ statuses: ['todo', 'done'] })], [() => own]);
    await plantWork(db, lumen, [makeStatusAdded(), makeTypeAdded()]);
    await clearExample(db, acme);
    assert.deepEqual([await ownWork(db, acme), await ownWork(db, lumen)], [['Ours'], ['Testing', 'Research']]);
  });
});

test('an entry a person gave the example’s name stays, whatever became of the example’s', async () => {
  const testing = makeStatusAdded();
  const rename =
    (from: string, name: string): Asking =>
    (held) =>
      makeStatusEdited(statusCalled(held, from), { name });
  const answers = [
    await workLeft([], [() => testing]),
    await workLeft([testing], [rename('Testing', 'QA'), rename('review', 'Testing')]),
    await workLeft([testing], [(held) => makeStatusRemoved(statusCalled(held, 'Testing')), () => testing]),
  ];
  assert.deepEqual(answers, [['Testing'], ['Testing', 'QA'], ['Testing']]);
});

test('the example’s status that means done goes with its type through it, and stays with a person’s', async () => {
  const out = makeStatusAdded({ name: 'Out', means: 'done' });
  const through =
    (name: string): Asking =>
    (held) =>
      makeTypeAdded({ name, statuses: ['todo', 'done', statusCalled(held, 'Out').id] });
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantWork(db, acme, [out]);
    const store = new DbWork(db, scopeFor(acme));
    const why = { by: makeEmail(), comment: '', moving: makeMoving(), isExample: true };
    await store.change((held, key) => workChanged(held, through('Research')(held), key), why);
    await clearExample(db, acme);
    assert.deepEqual(await store.read(), USUAL_KEPT);
  });
  assert.deepEqual(await workLeft([out], [through('Mine')]), ['Out', 'Mine']);
});

/** The names left of the priorities once the example went: «Critical», which it added, then what a person changed. */
function prioritiesLeft(own: (held: WorkPriorities) => PriorityAsked | null): Promise<(string | null)[]> {
  return withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const [store, why] = [new DbWork(db, scopeFor(acme)), { by: makeEmail(), comment: 'Set up', moving: makeMoving() }];
    const { name, color, note } = makePriority();
    const adding = makePriorityAdded({ name, color, note });
    const held = await store.rank((now, id) => prioritiesChanged(now, adding, id), { ...why, isExample: true });
    const asked = own(held);
    if (asked !== null) await store.rank((now, id) => prioritiesChanged(now, asked, id), why);
    await clearExample(db, acme);
    return (await store.read()).priorities.map((one) => one.name);
  });
}

test('#808: the example’s priority goes with it, another place in the list or not, and stays once a person changed it', async () => {
  const added = ({ priorities }: WorkPriorities): WorkPriority => priorities.at(-1) ?? assert.fail('no priority');
  const left = [
    await prioritiesLeft(() => null),
    await prioritiesLeft((held) => makePriorityEdited(added(held), { note: 'Ours' })),
    await prioritiesLeft((held) => makePriorityMoved([added(held).id], { seen: held.priorities.map(({ id }) => id) })),
  ];
  const usual = [null, null, null];
  assert.deepEqual(left, [usual, [...usual, 'Critical'], usual]);
});

/** What taking the example's status, used by none, off the lists brings where this many described tasks are kept. */
function broughtBeside(many: number): Promise<number> {
  return withWorkspace(async (db) => {
    await made(await harborIn(db));
    await multiplied(db, many);
    await described(db);
    const store = new DbWork(db, COPY_WORKSPACE);
    const why = { by: makeEmail(), comment: '', moving: makeMoving(), isExample: true };
    await store.change((held, key) => workChanged(held, makeStatusAdded(), key), why);
    const brought = await bytesOf(() => dropExampleWork({ db, scope: COPY_WORKSPACE }));
    assert.deepEqual(await store.read(), USUAL_KEPT);
    return brought;
  });
}

test('taking the example off the lists brings no task’s text: beside 400 described tasks as much as beside 200', async () => {
  const [few, many] = [await broughtBeside(200), await broughtBeside(400)];
  const told = Math.abs(many - few) < 1000 ? 'as much' : `${String(few)} bytes beside 200, ${String(many)} beside 400`;
  assert.deepEqual([few > 0, told], [true, 'as much']);
});
