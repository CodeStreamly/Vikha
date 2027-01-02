// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links between tasks on a real PostgreSQL as the app's role: one made, taken away and put back is read alike by
 * every server, follows its tasks to the keys they get, and any number of them costs the same few queries.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { OwnTasks } from '../../src/domain/ownTasks.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { COPY_WORKSPACE, queriesOf, withWorkspace } from './databases.ts';
import { blocking, harborIn, linked, made, multiplied, relinked } from './savedTasks.ts';

/** More links than one statement could name the values of. */
const MANY = 8000;

/** The links a server that reads them all afresh finds, each by its kind and its tasks. */
async function linksIn(db: Kysely<Database>): Promise<(readonly [string, string, string])[]> {
  const { links } = await new DbTasks(db, COPY_WORKSPACE).all();
  return links.map(({ kind, from, to }) => [kind, from, to]);
}

/** What the histories of the tasks say of links: whose, which side, the other task, and who did it. */
const linesOf = ({ tasks }: OwnTasks): unknown[] =>
  tasks.flatMap(({ key, history }) =>
    history.flatMap((line) => (line.field === 'link' ? [[key, line.side, line.from, line.to, line.by]] : [])),
  );

test('a link taken away is put back under its own id as it was made, and both histories tell each step', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    for (const title of ['First', 'Second']) await made(store, makeTaskAdding({ title }));
    await linked(store, { kind: 'checks', from: 'ACME-2', to: 'ACME-1' });
    const before = (await store.all()).links;
    const id = before[0]?.id ?? '';
    await relinked(store, id, false);
    const during = await linksIn(db);
    await relinked(store, id, true);
    const after = await new DbTasks(db, COPY_WORKSPACE).all();
    assert.deepEqual([during, after.links], [[], before]);
    assert.deepEqual(linesOf(after), [
      ...[
        ['ACME-1', 'to', null, 'ACME-2', 'pm-1'],
        ['ACME-1', 'to', 'ACME-2', null, 'dev-1'],
      ],
      ['ACME-1', 'to', null, 'ACME-2', 'dev-1'],
      ...[
        ['ACME-2', 'from', null, 'ACME-1', 'pm-1'],
        ['ACME-2', 'from', 'ACME-1', null, 'dev-1'],
      ],
      ['ACME-2', 'from', null, 'ACME-1', 'dev-1'],
    ]);
  });
});

test('a link follows its tasks to the keys they get, and a tracker’s keeps the key it was made with', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    await blocking(store, await made(store, makeTaskAdding({ title: 'Second' })), ['ACME-1', 'AC-1']);
    await sql`UPDATE task_keys SET task_key = 'ACME-9' WHERE task_key = 'ACME-1'`.execute(db);
    assert.deepEqual(await linksIn(db), [
      ['startAfterEnd', 'ACME-9', 'ACME-2'],
      ['startAfterEnd', 'AC-1', 'ACME-2'],
    ]);
  });
});

test('thousands of links made in one save are kept whole, by no more queries than a few take', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    const many = Array.from({ length: MANY }, (_, n) => `AC-${String(n)}`);
    await blocking(store, 'ACME-1', many);
    assert.equal((await linksIn(db)).length, MANY);
    const all = await queriesOf(db, (counting) => new DbTasks(counting, COPY_WORKSPACE).all());
    await sql`DELETE FROM kept_links WHERE from_key <> 'AC-1'`.execute(db);
    assert.equal(await queriesOf(db, (counting) => new DbTasks(counting, COPY_WORKSPACE).all()), all);
  });
}, 60_000);

test('the same link is kept once, however two saves come to it, and another workspace’s task is no end of one', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    await multiplied(db, 2);
    const twice = sql`INSERT INTO kept_links (workspace_id, kind, from_key, to_task_id)
      SELECT workspace_id, kind, from_key, to_task_id FROM kept_links`;
    await assert.rejects(twice.execute(db), /kept_links_once/u);
    await sql`UPDATE kept_links SET removed_at = '2026-12-04 09:00'`.execute(db);
    await twice.execute(db);
    assert.equal((await linksIn(db)).length, 1);
    await sql`INSERT INTO workspaces (name, address) VALUES ('Lumen Works', 'lumen-works')`.execute(db);
    const other = sql`UPDATE kept_links SET workspace_id = (SELECT id FROM workspaces WHERE name = 'Lumen Works')`;
    await assert.rejects(other.execute(db), /foreign key/u);
  });
});
