// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the rollbacks do to rows, on a real PostgreSQL as the app's role: the workspace's settings survive every
 * rollback down to the one that made their table, and a rollback that would change what a row means stops instead.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbVisits, lastAmong } from '../../src/infrastructure/database/visits.ts';
import { makeEmail } from '../factories.ts';
import { newerThan, rollBack, runFile, withMigrated, withWorkspace } from './databases.ts';

/** The migration after which a row names no workspace: the copy's workspace may go once it is rolled back. */
const NAMED = '20261219153802_rows_name_their_workspace.sql';

/** Roll back every migration newer than this one, the copy's workspace deleted once its rows name none. */
async function rolledBackTo(db: Kysely<Database>, migration: string): Promise<void> {
  for (const file of newerThan(migration)) {
    await rollBack(db, file);
    if (file === NAMED) await sql`delete from workspaces`.execute(db);
  }
}

test('the settings keep their value through every rollback down to the one that made their table', async () => {
  await withWorkspace(async (db, _url, id) => {
    await sql`insert into settings (id, value, workspace_id)
      values (1, ${JSON.stringify({ team: 'Acme' })}::jsonb, ${id}::uuid)`.execute(db);
    await rolledBackTo(db, '20261208143533_settings.sql');
    const { rows } = await sql<{ value: unknown }>`select value from settings`.execute(db);
    assert.deepEqual(rows, [{ value: { team: 'Acme' } }]);
  });
}, 120_000);

test('the rollback of kept deleted costs stops while a deleted cost is kept, and changes nothing', async () => {
  await withWorkspace(async (db, _url, id) => {
    await sql`insert into costs (id, kind, title, amount, currency, billing, from_day, deleted, workspace_id)
      values ('CO-001', 'tool', 'Lumen editor', 12, 'USD', 'month', '2026-12-01', true, ${id}::uuid)`.execute(db);
    await rolledBackTo(db, '20261217150841_deleted_money_kept.sql');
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
    await sql`insert into workspaces (name, address, created_at) values ('Acme', 'acme', '2026-12-01T09:00:00Z')`.execute(
      db,
    );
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
    await sql`with kept as (insert into workspaces (name, address) values ('Acme', 'acme') returning id)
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

test('the rollback of the invitations stops while one is kept, and the link sent stays', async () => {
  await withWorkspace(async (db, _url, id) => {
    await sql`insert into workspace_invitations (workspace_id, token_hash, email, name, invited_by, invited_by_name, expires_at)
      values (${id}::uuid, ${'a'.repeat(64)}, ${makeEmail('omar')}, 'Omar', ${makeEmail()}, 'Dana', now())`.execute(db);
    for (const file of newerThan('20261222182353_workspace_invitations.sql')) await rollBack(db, file);
    await assert.rejects(rollBack(db, '20261222182353_workspace_invitations.sql'), {
      message: 'workspace_invitations holds 1 row(s); the links sent would stop working',
    });
    const { rows } = await sql<{ name: string }>`select name from workspace_invitations`.execute(db);
    assert.deepEqual(rows, [{ name: 'Omar' }]);
  });
}, 120_000);

test('the rollback of the former addresses stops while one is kept, and the old link stays', async () => {
  await withWorkspace(async (db, _url, id) => {
    await sql`insert into workspace_former_addresses (workspace_id, address) values (${id}::uuid, 'old-acme')`.execute(
      db,
    );
    for (const file of newerThan('20261223093257_workspace_former_addresses.sql')) await rollBack(db, file);
    await assert.rejects(rollBack(db, '20261223093257_workspace_former_addresses.sql'), {
      message: 'workspace_former_addresses holds 1 row(s); the old links would stop leading to their workspaces',
    });
    const { rows } = await sql<{ address: string }>`select address from workspace_former_addresses`.execute(db);
    assert.deepEqual(rows, [{ address: 'old-acme' }]);
  });
}, 120_000);

test('#388: the rollback of the days people last came in stops while one is kept, and the day stays', async () => {
  await withWorkspace(async (db, _url, id) => {
    await new DbVisits(db).keep(id, makeEmail(), '2026-12-07');
    for (const file of newerThan('20261223141615_workspace_visits.sql')) await rollBack(db, file);
    await assert.rejects(rollBack(db, '20261223141615_workspace_visits.sql'), {
      message: 'workspace_visits holds the day somebody last came in; keep this migration while any exists',
    });
    assert.deepEqual([...(await lastAmong(db, [id], makeEmail()))], [[id, '2026-12-07']]);
  });
}, 120_000);

/** Keep the Acme Agent with one grant in the workspace Acme, allowed by Dana or by nobody. */
async function keepGrant(db: Kysely<Database>, email: string | null): Promise<void> {
  const client = randomUUID();
  const { rows } = await sql<{
    id: string;
  }>`insert into workspaces (name, address) values ('Acme', 'acme') returning id::text`.execute(db);
  const workspace = rows[0]?.id ?? '';
  await sql`insert into agent_clients (id, name, redirect_uris, workspace_id)
    values (${client}::uuid, 'Acme Agent', array['http://localhost:4100/callback'], ${workspace}::uuid)`.execute(db);
  await sql`insert into agent_grants (agent_client_id, rights, resource, person_email, person_name, workspace_id)
    values (${client}::uuid, 'read', 'https://vikha.acme.example/mcp', ${email},
      ${email === null ? null : 'Dana'}, ${workspace}::uuid)`.execute(db);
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

/** The migration that keys a client's registration by its workspace. */
const PER_WORKSPACE = '20261221213817_agent_clients_per_workspace.sql';

test('a connected client and its grant stay through the key by workspace, its rollback and the key again', async () => {
  await withMigrated(async (db) => {
    await keepGrant(db, makeEmail());
    for (const file of newerThan(PER_WORKSPACE)) await rollBack(db, file);
    await rollBack(db, PER_WORKSPACE);
    await runFile(db, join(MIGRATIONS, PER_WORKSPACE));
    const { rows } = await sql<{ name: string; rights: string }>`select c.name, g.rights from agent_grants g
      join agent_clients c on c.id = g.agent_client_id and c.workspace_id = g.workspace_id`.execute(db);
    assert.deepEqual(rows, [{ name: 'Acme Agent', rights: 'read' }]);
  });
}, 120_000);

test('the rollback of the key by workspace stops while two workspaces keep one client, and both stay', async () => {
  await withMigrated(async (db) => {
    await keepGrant(db, makeEmail());
    await sql`with lumen as (insert into workspaces (name, address) values ('Lumen Works', 'lumen-works') returning id)
      insert into agent_clients (id, name, redirect_uris, workspace_id)
      select c.id, c.name, c.redirect_uris, lumen.id from agent_clients c, lumen`.execute(db);
    for (const file of newerThan(PER_WORKSPACE)) await rollBack(db, file);
    await assert.rejects(rollBack(db, PER_WORKSPACE), {
      message: 'two workspaces keep the same 1 AI client(s); the key on the id alone could not keep both',
    });
    const { rows } = await sql<{ name: string }>`select name from agent_clients`.execute(db);
    assert.deepEqual(rows, [{ name: 'Acme Agent' }, { name: 'Acme Agent' }]);
  });
}, 120_000);

/** The migration that keeps the projects a workspace knows. */
const PROJECTS = '20261222165410_projects.sql';

test('the rollback of the projects stops while a renamed one is kept, and drops those their names make again', async () => {
  await withMigrated(async (db) => {
    await sql`with kept as (insert into workspaces (name, address) values ('Acme', 'acme') returning id)
      insert into projects (workspace_id, project, name, former_names)
      select id, 'lumenworks', 'Lumen — Works', '[{"name": "Lumen", "until": null}]'::jsonb from kept`.execute(db);
    for (const file of newerThan(PROJECTS)) await rollBack(db, file);
    const refused = { message: 'projects holds 1 renamed project(s); their payments would lose them' };
    await assert.rejects(rollBack(db, PROJECTS), refused);
    await sql`update projects set former_names = '[]', name = 'Lumen'`.execute(db);
    await assert.rejects(rollBack(db, PROJECTS), refused);
    await sql`update projects set name = 'Lumen — Works'`.execute(db);
    await rollBack(db, PROJECTS);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.projects') is null as gone`.execute(db);
    assert.deepEqual(rows, [{ gone: true }]);
  });
}, 120_000);

/** The migration that gives projects a code and a history. */
const PROJECT_CHANGES = '20261222174934_project_changes.sql';

test('the rollback of the projects’ changes stops while a code or a line of a history is kept, then loses nothing', async () => {
  await withMigrated(async (db) => {
    await sql`with kept as (insert into workspaces (name, address) values ('Acme', 'acme') returning id)
      insert into projects (workspace_id, project, name, code) select id, 'app', 'App', 'APP' from kept`.execute(db);
    for (const file of newerThan(PROJECT_CHANGES)) await rollBack(db, file);
    const refused = { message: 'projects hold a code or a history; keep this migration while any exists' };
    await assert.rejects(rollBack(db, PROJECT_CHANGES), refused);
    await sql`update projects set code = null`.execute(db);
    await sql`insert into project_log (workspace_id, project, position, at, by_person, action, summary, comment, naming_before)
      select workspace_id, project, 0, now(), 'pm-1', 'project.edit', 'renamed', 'asked', '{}'::jsonb from projects`.execute(
      db,
    );
    await assert.rejects(rollBack(db, PROJECT_CHANGES), refused);
    await sql`delete from project_log`.execute(db);
    await rollBack(db, PROJECT_CHANGES);
    const { rows } = await sql`select project, name from projects`.execute(db);
    assert.deepEqual(rows, [{ project: 'app', name: 'App' }]);
  });
}, 120_000);

/** The migration that keeps what people decide about the problems. */
const DECISIONS = '20261223094737_problem_decisions.sql';

test('the rollback of the decisions stops while one is kept in any of its tables, then drops all three', async () => {
  await withWorkspace(async (db, _url, id) => {
    for (const file of newerThan(DECISIONS)) await rollBack(db, file);
    const message =
      'problem_checks, problem_dismissals or item_marks holds a decision; keep this migration while any exists';
    const said = sql`${id}::uuid, now(), 'pm-1', 'said', 'agreed'`;
    const kept = [
      sql`insert into problem_checks (workspace_id, at, by_person, summary, comment, rule, action)
        values (${said}, 'overdue', 'check.off')`,
      sql`insert into problem_dismissals (workspace_id, at, by_person, summary, comment, problem, rule, facts, action)
        values (${said}, 'overdue:AC-1', 'overdue', '', 'problem.dismiss')`,
      sql`insert into item_marks (workspace_id, at, by_person, summary, comment, item, mark, is_on)
        values (${said}, 'AC-1', 'shared', true)`,
    ];
    for (const row of kept) {
      await row.execute(db);
      await assert.rejects(rollBack(db, DECISIONS), { message });
      await sql`truncate problem_checks, problem_dismissals, item_marks`.execute(db);
    }
    await rollBack(db, DECISIONS);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.problem_checks') is null
      and to_regclass('public.problem_dismissals') is null and to_regclass('public.item_marks') is null as gone`.execute(
      db,
    );
    assert.deepEqual(rows, [{ gone: true }]);
  });
}, 120_000);

/** The migration that keeps the names and photos people chose. */
const PROFILES = '20261223103845_profiles.sql';

test('the rollback of the profiles stops while anybody chose anything, and drops an account’s photo alone', async () => {
  await withWorkspace(async (db, _url, id) => {
    for (const file of newerThan(PROFILES)) await rollBack(db, file);
    await sql`insert into profiles (workspace_id, email, name) values (${id}::uuid, ${makeEmail()}, 'Dana')`.execute(
      db,
    );
    const message = 'profiles holds a name or a photo a person chose; keep this migration while any exists';
    await assert.rejects(rollBack(db, PROFILES), { message });
    await sql`update profiles set name = null, account_picture = 'https://photos.example/dana.png'`.execute(db);
    await rollBack(db, PROFILES);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.profiles') is null as gone`.execute(db);
    assert.deepEqual(rows, [{ gone: true }]);
  });
}, 120_000);
