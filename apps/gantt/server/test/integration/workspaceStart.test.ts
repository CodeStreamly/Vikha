// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's start and its workspace: the first start moves the settings the environment gives into the workspace and
 * makes the copy's key; a later start with none of them in the environment still has them, and one it sets wins.
 */
import assert from 'node:assert/strict';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'kysely';
import { test } from 'vitest';
import { envFor, settle, teamFor, type Env } from '../../src/environment.ts';
import { demoDraft } from '../../src/domain/demo.ts';
import { makeNewcomer } from '../copying.ts';
import type { TeamSource } from '../../src/application/ports.ts';
import type { Kysely } from 'kysely';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { wire } from '../../src/wiring.ts';
import { folder, KeptReports } from '../serving.ts';
import { FIXTURES } from '../support.ts';
import { makeTeamToml, makeWorkspaceEnv } from '../workspaces.ts';
import { withDatabase, withMigrated } from './databases.ts';
import { whileAcmeIsKept } from './startedBeside.ts';

/** The tracker's settings, as the environment names them. */
const MOVED = ['ATLASSIAN_SITE', 'JIRA_PROJECT', 'ATLASSIAN_EMAIL', 'ATLASSIAN_API_TOKEN', 'PRIORITIES_PAGE_ID'];

/** The environment every start needs, over this folder and database. */
function startEnv(root: string, url: string): Record<string, string> {
  return { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: join(root, 'data'), STATIC_DIR: root, DATABASE_URL: url };
}

/** The workspace a start settles on, its team and the team's time zone. */
async function settled(env: Env, db: Kysely<Database>): Promise<{ readonly team: TeamSource; readonly zone: string }> {
  const team = teamFor(env, await settle(env, db), db);
  return { team, zone: (await team.read()).timezone };
}

/** The tracker's settings a start ends with, given this environment. */
async function settingsAfter(env: Record<string, string>): Promise<(string | undefined)[]> {
  const wired = await wire(env, new KeptReports());
  await wired.db.destroy();
  return MOVED.map((name) => wired.env[name]);
}

test("the first start moves the tracker's settings into the workspace; a start without them keeps them", async () => {
  await withDatabase(async (url) => {
    const root = folder();
    await settingsAfter({ ...startEnv(root, url), ...makeWorkspaceEnv() });
    assert.deepEqual(
      [await settingsAfter(startEnv(root, url)), statSync(join(root, 'data', 'workspace.key')).mode & 0o777],
      [['https://acme.example', 'ACME', 'pm@acme.example', 'token-1', '42'], 0o600],
    );
  });
});

test('a value the environment sets after the move wins over the kept one', async () => {
  await withDatabase(async (url) => {
    const root = folder();
    await settingsAfter({ ...startEnv(root, url), ...makeWorkspaceEnv() });
    const later = await settingsAfter({ ...startEnv(root, url), JIRA_PROJECT: 'LUMEN' });
    assert.deepEqual(later, ['https://acme.example', 'LUMEN', 'pm@acme.example', 'token-1', '42']);
  });
});

test('the first start moves the team file into the workspace; a later start reads it with the file gone', async () => {
  await withMigrated(async (db) => {
    const root = folder();
    const first = await settled({ TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root }, db);
    const later = await settled({ TEAM_FILE: join(root, 'gone.toml'), CACHE_DIR: root }, db);
    const team = await later.team.read();
    assert.deepEqual(
      [first.zone, later.zone, team.members.map((member) => member.id)],
      ['Europe/Kyiv', 'Europe/Kyiv', ['dev-1', 'pm-1']],
    );
  });
});

test('a workspace kept before its team moved in takes the team file on the next start', async () => {
  await withMigrated(async (db) => {
    const root = folder();
    await settled({ ...makeWorkspaceEnv(), TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: root }, db);
    const moved = await settled({ TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root }, db);
    assert.deepEqual([moved.zone, (await moved.team.read()).members.length], ['Europe/Kyiv', 2]);
  });
});

test('the key is made where VIKHA_KEY_FILE names it', async () => {
  await withMigrated(async (db) => {
    const root = folder();
    const key = join(root, 'keys', 'copy.key');
    await settle(
      { ...makeWorkspaceEnv(), TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: join(root, 'data'), VIKHA_KEY_FILE: key },
      db,
    );
    assert.equal(statSync(key).mode & 0o777, 0o600);
  });
});

test('a team file changed after the move is the team read at once: a person taken out of it is out', async () => {
  await withMigrated(async (db) => {
    const root = folder();
    const team = join(root, 'team.toml');
    writeFileSync(team, readFileSync(`${FIXTURES}config.toml`, 'utf8'));
    const kept = await settled({ TEAM_FILE: team, CACHE_DIR: root }, db);
    const before = await kept.team.read();
    writeFileSync(team, 'timezone = "America/New_York"\n');
    const after = await kept.team.read();
    const restarted = await settled({ TEAM_FILE: join(root, 'gone.toml'), CACHE_DIR: root }, db);
    assert.deepEqual(
      [before.members.length, after.members.length, after.timezone, (await restarted.team.read()).members.length],
      [2, 0, 'America/New_York', 0],
    );
  });
});

test('a team file read again unchanged, on this start or the next, is not written again', async () => {
  await withMigrated(async (db) => {
    const root = folder();
    const env = { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root };
    const stamp = async (): Promise<string> =>
      (await sql<{ at: string }>`SELECT updated_at::text AS at FROM workspaces`.execute(db)).rows
        .map((r) => r.at)
        .join();
    const first = await settled(env, db);
    const moved = await stamp();
    await first.team.read();
    await (await settled(env, db)).team.read();
    assert.equal(await stamp(), moved);
  });
});

test('a new copy whose environment and team file give nothing holds no workspace and keeps no mark', async () => {
  await withMigrated(async (db) => {
    const root = folder();
    const { workspace, store } = await settle({ TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: root }, db);
    assert.deepEqual([workspace, await store.hadOne()], [null, false]);
  });
});

test('a copy whose workspace was deleted stays empty on the next start, whatever the environment gives', async () => {
  await withMigrated(async (db) => {
    const root = folder();
    const env = { ...makeWorkspaceEnv(), TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root };
    const settled = await settle(env, db);
    await settled.store.wipe(settled.workspace?.id ?? '');
    const restarted = await settle(env, db);
    const team = await teamFor(env, restarted, db).read();
    assert.deepEqual([restarted.workspace, team.members], [null, []]);
  });
});

test("a demo's team is the one it keeps: the team file and the environment's tracker are not read", async () => {
  await withMigrated(async (db) => {
    const root = folder();
    const empty = await settle({ TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: root }, db);
    const demo = await empty.store.keepFirst(
      demoDraft(makeTeamToml(), makeNewcomer(), { name: 'Demo', made: '2026-12-18', seat: 'pm-1' }),
    );
    const env = { ...makeWorkspaceEnv(), TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root };
    const restarted = await settle(env, db);
    const team = await teamFor(env, restarted, db).read();
    assert.deepEqual(
      [
        restarted.workspace?.id,
        team.members.map((member) => member.id),
        envFor(env, restarted.workspace)['JIRA_PROJECT'],
      ],
      [demo?.id, ['dev-1', 'person-7'], ''],
    );
  });
});

test('a start that finds another server keeping the first workspace waits for it and settles on that one', async () => {
  await withMigrated(async (db) => {
    const env = { ...makeWorkspaceEnv(), TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: folder() };
    const starting = await whileAcmeIsKept(db, () => settle(env, db));
    assert.equal((await starting.done).workspace?.name, 'Acme');
  });
});
