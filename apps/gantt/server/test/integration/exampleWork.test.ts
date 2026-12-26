// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types the example added, deleted with it on a real PostgreSQL: its own go, types before statuses, and
 * whatever a person added or changed stays, by whatever name, with the statuses their types go through.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type WorkAdding, type WorkAsked, type WorkLists } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import { workChanged } from '../../src/domain/changingWork.ts';
import { deleteExample } from '../../src/infrastructure/database/exampleRows.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import { makeStatusAdded, makeStatusEdited, makeStatusRemoved, makeTypeAdded, statusCalled } from '../work.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';

/** Deletes the example of the workspace, one that brought no other record. */
function clear(db: Kysely<Database>, id: string): Promise<void> {
  const gone = { payments: [], members: [], recorded: { by: 'acct-pm', reason: '^Set up$' } };
  return db.transaction().execute((trx) => deleteExample({ db: trx, scope: scopeFor(id) }, gone));
}

/** Asks for a change of the lists held at that moment. */
type Asking = (held: WorkLists) => WorkAsked;

/** The statuses and types the workspace starts with, those its example added, then what a person changed. */
async function plantWork(
  db: Kysely<Database>,
  id: string,
  added: readonly WorkAdding[],
  own: Asking[] = [],
): Promise<void> {
  const [scope, why] = [scopeFor(id), { by: makeEmail(), comment: 'Set up' }];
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
    await clear(db, acme);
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
    await clear(db, acme);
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
    const why = { by: makeEmail(), comment: '', isExample: true };
    await store.change((held, key) => workChanged(held, through('Research')(held), key), why);
    await clear(db, acme);
    assert.deepEqual(await store.read(), USUAL_WORK);
  });
  assert.deepEqual(await workLeft([out], [through('Mine')]), ['Out', 'Mine']);
});
