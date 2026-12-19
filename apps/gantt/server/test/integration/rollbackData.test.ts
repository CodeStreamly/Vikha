// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the rollbacks do to rows, on a real PostgreSQL as the app's role: the workspace's settings survive every
 * rollback down to the one that made their table, and a rollback that would change what a row means stops instead.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeEmail } from '../factories.ts';
import { runFile, withMigrated } from './databases.ts';

/** The rollbacks' folder, beside the migrations'. */
const ROLLBACKS = join(dirname(MIGRATIONS), 'rollbacks');

/** Run a rollback's SQL in one transaction, as a migration runs. */
function rollBack(db: Kysely<Database>, file: string): Promise<void> {
  return runFile(db, join(ROLLBACKS, file));
}

/** The rollbacks newer than the given migration, the newest first. */
function newerThan(version: string): string[] {
  return readdirSync(ROLLBACKS)
    .filter((name) => name.endsWith('.sql') && name > version)
    .sort()
    .reverse();
}

test('the settings keep their value through every rollback down to the one that made their table', async () => {
  await withMigrated(async (db) => {
    await sql`insert into settings (id, value) values (1, ${JSON.stringify({ team: 'Acme' })}::jsonb)`.execute(db);
    for (const file of newerThan('20261208143533_settings.sql')) await rollBack(db, file);
    const { rows } = await sql<{ value: unknown }>`select value from settings`.execute(db);
    assert.deepEqual(rows, [{ value: { team: 'Acme' } }]);
  });
}, 120_000);

test('the rollback of kept deleted costs stops while a deleted cost is kept, and changes nothing', async () => {
  await withMigrated(async (db) => {
    await sql`insert into costs (id, kind, title, amount, currency, billing, from_day, deleted)
      values ('CO-001', 'tool', 'Lumen editor', 12, 'USD', 'month', '2026-12-01', true)`.execute(db);
    for (const file of newerThan('20261217150841_deleted_money_kept.sql')) await rollBack(db, file);
    await assert.rejects(rollBack(db, '20261217150841_deleted_money_kept.sql'), {
      message: 'deleted costs are kept; keep this migration while any exists',
    });
    const { rows } = await sql<{ id: string; deleted: boolean }>`select id, deleted from costs`.execute(db);
    assert.deepEqual(rows, [{ id: 'CO-001', deleted: true }]);
  });
}, 120_000);

test("the copy's mark rolls back while the copy holds its workspace, and stops once its workspace was deleted", async () => {
  await withMigrated(async (db) => {
    await sql`insert into copy_marks default values`.execute(db);
    for (const file of newerThan('20261218092408_copy_marks.sql')) await rollBack(db, file);
    await assert.rejects(rollBack(db, '20261218092408_copy_marks.sql'), {
      message: "copy_marks says this copy's workspace was deleted; without it a start would draft one again",
    });
    const { rows } = await sql<{ id: number }>`select id from copy_marks`.execute(db);
    assert.deepEqual(rows, [{ id: 1 }]);
  });
}, 120_000);

test("a copy upgraded with its workspace is marked as having had one, from the workspace's first day", async () => {
  await withMigrated(async (db) => {
    await sql`insert into workspaces (name, created_at) values ('Acme', '2026-12-01T09:00:00Z')`.execute(db);
    for (const file of newerThan('20261218092407')) await rollBack(db, file);
    await runFile(db, join(MIGRATIONS, '20261218092408_copy_marks.sql'));
    const { rows } = await sql<{ at: string }>`select first_workspace_at::text as at from copy_marks`.execute(db);
    assert.deepEqual(rows, [{ at: '2026-12-01 09:00:00+00' }]);
  });
}, 120_000);

test('a copy upgraded with no workspace is not marked, so its first start may still draft one', async () => {
  await withMigrated(async (db) => {
    for (const file of newerThan('20261218092407')) await rollBack(db, file);
    await runFile(db, join(MIGRATIONS, '20261218092408_copy_marks.sql'));
    const { rows } = await sql<{ id: number }>`select id from copy_marks`.execute(db);
    assert.deepEqual(rows, []);
  });
}, 120_000);

test('the rollback of the settings’ history stops while a change is kept in it, and the change stays', async () => {
  await withMigrated(async (db) => {
    await sql`with kept as (insert into workspaces (name) values ('Acme') returning id)
      insert into workspace_log (workspace_id, by_person, action, summary)
      select id, ${makeEmail('nadia')}, 'workspace.edit', 'Name: Acme' from kept`.execute(db);
    for (const file of newerThan('20261218214634_workspace_log.sql')) await rollBack(db, file);
    await assert.rejects(rollBack(db, '20261218214634_workspace_log.sql'), {
      message: 'workspace_log holds 1 row(s); the history of the settings would be lost',
    });
    const { rows } = await sql<{ summary: string }>`select summary from workspace_log`.execute(db);
    assert.deepEqual(rows, [{ summary: 'Name: Acme' }]);
  });
}, 120_000);

/** Keep the Acme Agent with one grant, allowed by Dana or by nobody. */
async function keepGrant(db: Kysely<Database>, email: string | null): Promise<void> {
  const client = randomUUID();
  await sql`insert into agent_clients (id, name, redirect_uris)
    values (${client}::uuid, 'Acme Agent', array['http://localhost:4100/callback'])`.execute(db);
  await sql`insert into agent_grants (agent_client_id, rights, resource, person_email, person_name)
    values (${client}::uuid, 'read', 'https://vikha.acme.example/mcp', ${email},
      ${email === null ? null : 'Dana'})`.execute(db);
}

test('the rollback of the grant person stops while a grant names who allowed it, and changes nothing', async () => {
  await withMigrated(async (db) => {
    await keepGrant(db, makeEmail());
    for (const file of newerThan('20261218214553_agent_grant_person.sql')) await rollBack(db, file);
    await assert.rejects(rollBack(db, '20261218214553_agent_grant_person.sql'), {
      message: 'agent grants or codes name 1 person(s) who allowed a client; their agents would read as the owner',
    });
    const { rows } = await sql<{ person_email: string }>`select person_email from agent_grants`.execute(db);
    assert.deepEqual(rows, [{ person_email: makeEmail() }]);
  });
}, 120_000);

test('a grant that names nobody keeps its rights through the rollback of the grant person', async () => {
  await withMigrated(async (db) => {
    await keepGrant(db, null);
    await rollBack(db, '20261218214553_agent_grant_person.sql');
    const { rows } = await sql<{ rights: string }>`select rights from agent_grants`.execute(db);
    assert.deepEqual(rows, [{ rights: 'read' }]);
  });
}, 120_000);
