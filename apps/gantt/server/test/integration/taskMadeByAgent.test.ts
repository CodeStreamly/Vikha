// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which agent made a task kept in Vikha, on a real PostgreSQL as the app's role (#28): read back as it was kept, a task
 * saved before unchanged, and the way back stopped while any task has one.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql } from 'kysely';
import { test } from 'vitest';
import { madeBy } from '../../src/domain/savingTasks.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { makeTaskChanging } from '../ownTasks.ts';
import { newerThan, rollBack, rollBackThrough, runFile, withWorkspace } from './databases.ts';
import { changed, harborIn, made } from './savedTasks.ts';

/** The migration that adds it. */
const AGENT = '20261227151502_task_made_by_agent.sql';

test('a task an agent made says so, after a change too; one a person made, before the migration too, names none', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    const before = (await store.all()).tasks;
    await rollBackThrough(db, AGENT);
    for (const file of [AGENT, ...newerThan(AGENT).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    assert.deepEqual((await store.all()).tasks, before);
    await made(store, undefined, undefined, (written) => madeBy(written, 'Agent'));
    await changed(store, 'ACME-2', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
    assert.deepEqual(
      (await store.all()).tasks.map(({ key, made: { by, agent } }) => [key, by, agent]),
      [
        ['ACME-1', 'pm-1', undefined],
        ['ACME-2', 'pm-1', 'Agent'],
      ],
    );
  });
}, 120_000);

test('its rollback stops while a task says an agent made it, and the database keeps no agent of no name', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store, undefined, undefined, (written) => madeBy(written, 'Agent'));
    await assert.rejects(sql`update tasks set made_agent = ''`.execute(db), /tasks_made_agent_check/u);
    for (const file of newerThan(AGENT)) await rollBack(db, file);
    const kept = 'tasks holds one that an agent made; keep this migration while any does';
    await assert.rejects(rollBack(db, AGENT), { message: kept });
    await sql`update tasks set made_agent = null`.execute(db);
    await rollBack(db, AGENT);
  });
}, 120_000);
