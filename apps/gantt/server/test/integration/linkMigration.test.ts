// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migration of the links between tasks on a real PostgreSQL as the app's role: every key a task was said to block
 * becomes one link or is settled, the old rows stay, and its rollback gives back what the version before can say.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { COPY_WORKSPACE, newerThan, rollBack, rollBackThrough, runThrough, withWorkspace } from './databases.ts';
import { blocking, harborIn, linked, made } from './savedTasks.ts';

/** The migration that keeps the links. */
const LINKS = '20270101183429_links_between_tasks.sql';

/** What each task was said to block before it: the task by its title, the key, and its place. */
const SAID = [
  ...[
    ['First', 'ACME-2', 0],
    ['First', 'OLD-3', 1],
    ['First', 'ACME-3', 2],
  ],
  ...[
    ['Second', 'ACME-1', 0],
    ['Second', 'AC-1', 1],
  ],
  ['Third', 'ACME-3', 0],
] as const;

/** A line of a history as the version before wrote it: «First» was said to block a task. */
const OLD_LINE = `INSERT INTO task_log (workspace_id, task_id, field, was, becomes, by_person, at)
  SELECT workspace_id, id, 'blocks', '[]', '["ACME-2"]', 'pm-1', '2026-12-03 14:05' FROM tasks WHERE title = 'First'`;

/** «First», «Second» and «Third», which had another key once, as the version before kept them with what each blocks. */
async function planted(db: Kysely<Database>): Promise<void> {
  const store = await harborIn(db);
  for (const title of ['First', 'Second', 'Third']) await made(store, makeTaskAdding({ title }));
  await rollBackThrough(db, LINKS);
  await sql.raw(OLD_LINE).execute(db);
  await sql`INSERT INTO task_keys (workspace_id, task_id, task_key, is_present)
    SELECT workspace_id, id, 'OLD-3', false FROM tasks WHERE title = 'Third'`.execute(db);
  for (const [title, key, position] of SAID) {
    await sql`INSERT INTO task_links (workspace_id, task_id, blocks_key, position)
      SELECT workspace_id, id, ${key}, ${position}::int FROM tasks WHERE title = ${title}`.execute(db);
  }
}

/** What the old table says each task blocks. */
async function saidIn(db: Kysely<Database>): Promise<unknown[]> {
  const { rows } = await sql<{
    title: string;
    key: string;
    position: number;
  }>`SELECT tasks.title, blocks_key AS key, position
    FROM task_links JOIN tasks ON tasks.id = task_links.task_id ORDER BY tasks.title, position`.execute(db);
  return rows.map(({ title, key, position }) => [title, key, position]);
}

test('each key a task blocked becomes a link by nobody known, one a pair, none to itself; its old lines are read on', async () => {
  await withWorkspace(async (db) => {
    await planted(db);
    await runThrough(db, LINKS);
    const { links, tasks } = await new DbTasks(db, COPY_WORKSPACE).all();
    assert.deepEqual(
      links.map(({ kind, from, to, by, at }) => [kind, from, to, by, at]),
      [
        ['startAfterEnd', 'ACME-2', 'ACME-1', null, null],
        ['startAfterEnd', 'ACME-3', 'ACME-1', null, null],
        ['startAfterEnd', 'AC-1', 'ACME-2', null, null],
      ],
    );
    assert.deepEqual(await saidIn(db), SAID);
    const told = tasks.flatMap(({ history }) => history.map(({ field, from, to }) => [field, from, to]));
    assert.deepEqual(told, [['blocks', [], ['ACME-2']]]);
  });
}, 120_000);

test('its rollback gives the old rows back with the links made since and without those taken away', async () => {
  await withWorkspace(async (db) => {
    await planted(db);
    await runThrough(db, LINKS);
    const store = new DbTasks(db, COPY_WORKSPACE);
    await blocking(store, 'ACME-1', ['AC-2']);
    await sql`UPDATE kept_links SET removed_at = '2026-12-04 09:00'
      WHERE from_task_id = (SELECT id FROM tasks WHERE title = 'Second')`.execute(db);
    await rollBackThrough(db, LINKS);
    assert.deepEqual(await saidIn(db), [
      ...[
        ['First', 'OLD-3', 1],
        ['First', 'ACME-3', 2],
        ['First', 'AC-2', 3],
      ],
      ['Second', 'AC-1', 1],
      ['Third', 'ACME-3', 0],
    ]);
  });
}, 120_000);

test('its rollback stops while a history tells of a link, or a link is there the version before cannot say', async () => {
  await withWorkspace(async (db) => {
    await planted(db);
    await runThrough(db, LINKS);
    await linked(new DbTasks(db, COPY_WORKSPACE), { kind: 'related', from: 'ACME-3', to: 'ACME-2' });
    for (const file of newerThan(LINKS)) await rollBack(db, file);
    const told = 'task_log tells of links made or taken away; keep this migration while it does';
    await assert.rejects(rollBack(db, LINKS), { message: told });
    await sql`DELETE FROM task_log`.execute(db);
    const unsaid = 'kept_links holds a link task_links cannot say; keep this migration while it does';
    await assert.rejects(rollBack(db, LINKS), { message: unsaid });
    await sql`DELETE FROM kept_links WHERE kind = 'related'`.execute(db);
    await rollBack(db, LINKS);
    assert.deepEqual(await saidIn(db), SAID);
  });
}, 120_000);

test('the database itself refuses a link with no task at an end, one with two, and a line that says half of one', async () => {
  await withWorkspace(async (db) => {
    await made(await harborIn(db));
    const ends = [
      [sql`(workspace_id, kind, to_task_id)`, sql`workspace_id, 'related', id`, 'kept_links_one_from'],
      [
        sql`(workspace_id, kind, from_key, to_task_id, to_key)`,
        sql`workspace_id, 'related', 'AC-1', id, 'AC-2'`,
        'kept_links_one_to',
      ],
      [
        sql`(workspace_id, kind, from_key, to_key)`,
        sql`workspace_id, 'related', 'AC-1', 'AC-1'`,
        'kept_links_two_tasks',
      ],
    ] as const;
    for (const [columns, values, refusal] of ends) {
      const link = sql`INSERT INTO kept_links ${columns} SELECT ${values} FROM tasks`;
      await assert.rejects(link.execute(db), { constraint: refusal });
    }
    const half = sql`INSERT INTO task_log (workspace_id, task_id, field, was, becomes, at, link_kind)
      SELECT workspace_id, id, 'link', 'null', '"AC-1"', '2026-12-03 14:05', 'related' FROM tasks`;
    await assert.rejects(half.execute(db), { constraint: 'task_log_link_told' });
  });
}, 120_000);
