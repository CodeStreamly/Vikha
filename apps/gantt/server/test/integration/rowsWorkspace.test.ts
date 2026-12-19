// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every row of a workspace's data names its workspace (#244), on a real PostgreSQL as the app's role: the rows of a
 * copy upgraded with its workspace are given it, those of a copy that held none are claimed by the workspace it makes,
 * a row written later names it, and the way back stops once rows could no longer be told apart.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { DbAgentKeys } from '../../src/infrastructure/database/stores.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeRegistration } from '../factories.ts';
import { makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { newerThan, rollBack, runFile, withMigrated } from './databases.ts';
import { COPY_WORKSPACE } from '../../src/infrastructure/database/queries.ts';

/** The migration under test. */
const NAMED = '20261219153802_rows_name_their_workspace.sql';

/** The agent key's digest: a SHA-256 in hex. */
const DIGEST = 'a'.repeat(64);

/** The workspace each named table's rows name, by table. */
async function namedIn(db: Kysely<Database>): Promise<Record<string, unknown>> {
  const { rows } = await sql<{ name: string; workspace: string | null }>`
    select 'settings' as name, workspace_id::text as workspace from settings
    union all select 'agent_key', workspace_id::text from agent_key
    union all select 'agent_clients', workspace_id::text from agent_clients`.execute(db);
  return Object.fromEntries(rows.map((row) => [row.name, row.workspace]));
}

/** The copy back before the migration, with the page's settings and an agent key kept. */
async function beforeWithRows(db: Kysely<Database>): Promise<void> {
  for (const file of newerThan(NAMED.replace('.sql', '')).concat(NAMED)) await rollBack(db, file);
  await sql`insert into settings (id, value) values (1, '{}'::jsonb)`.execute(db);
  await sql`insert into agent_key (id, digest) values (1, ${DIGEST})`.execute(db);
}

test('a copy upgraded with its workspace has every row given to it', async () => {
  await withMigrated(async (db) => {
    await beforeWithRows(db);
    const { rows } = await sql<{
      id: string;
    }>`insert into workspaces (name) values ('Acme') returning id::text`.execute(db);
    await runFile(db, join(MIGRATIONS, NAMED));
    assert.deepEqual(await namedIn(db), { settings: rows[0]?.id, agent_key: rows[0]?.id });
  });
}, 120_000);

test('a copy that held no workspace keeps its rows unnamed until the workspace it makes claims them', async () => {
  await withMigrated(async (db) => {
    await beforeWithRows(db);
    await runFile(db, join(MIGRATIONS, NAMED));
    const before = await namedIn(db);
    const made = await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft());
    await new DbAgentAccess(db, COPY_WORKSPACE).addClient({ id: randomUUID(), ...makeRegistration() });
    const id = made?.id;
    assert.deepEqual(
      [before, await namedIn(db)],
      [
        { settings: null, agent_key: null },
        { settings: id, agent_key: id, agent_clients: id },
      ],
    );
  });
}, 120_000);

test('the way back keeps the rows of one workspace, and stops while the copy holds two', async () => {
  await withMigrated(async (db) => {
    await sql`insert into workspaces (name) values ('Acme')`.execute(db);
    await new DbAgentKeys(db, COPY_WORKSPACE).keep(DIGEST);
    await rollBack(db, NAMED);
    const kept = await sql<{ digest: string }>`select digest from agent_key`.execute(db);
    await runFile(db, join(MIGRATIONS, NAMED));
    await sql`insert into workspaces (name) values ('Lumen Works')`.execute(db);
    await assert.rejects(rollBack(db, NAMED), {
      message: 'the copy holds 2 workspaces; their rows could no longer be told apart',
    });
    assert.deepEqual(kept.rows, [{ digest: DIGEST }]);
  });
}, 120_000);
