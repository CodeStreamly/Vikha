// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces on a real PostgreSQL: the first one is kept once and read back on every start, its tokens sealed
 * with the copy's key.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { DbTeam } from '../../src/infrastructure/database/team.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import {
  makeKey,
  makeTeamToml,
  makeWorkspaceDraft,
  makeWorkspaceSecrets,
  makeWorkspaceSettings,
} from '../workspaces.ts';
import { withMigrated } from './databases.ts';

test('the first workspace is kept once; a later start reads it back over a new connection', async () => {
  await withMigrated(async (db, url) => {
    const kept = await new DbWorkspaces(db, new Sealer(makeKey())).firstOr(makeWorkspaceDraft());
    const again = connect(url);
    const read = await new DbWorkspaces(again, new Sealer(makeKey())).firstOr(
      makeWorkspaceDraft({ name: 'Lumen Works' }),
    );
    await again.destroy();
    const { rows } = await sql<{ count: string }>`SELECT count(*)::text AS count FROM workspaces`.execute(db);
    assert.deepEqual([read, { ...kept, id: '' }, rows], [kept, { ...makeWorkspaceDraft(), id: '' }, [{ count: '1' }]]);
  });
});

test('the tokens are kept sealed, never as they are', async () => {
  await withMigrated(async (db) => {
    await new DbWorkspaces(db, new Sealer(makeKey())).firstOr(makeWorkspaceDraft());
    const { rows } = await sql<{
      secrets: string;
      settings: unknown;
    }>`SELECT secrets, settings FROM workspaces`.execute(db);
    const [row] = rows;
    assert.deepEqual(
      [
        row?.secrets.includes('token-1'),
        JSON.stringify(row?.settings).includes('token-1'),
        row?.secrets.split('.').length,
      ],
      [false, false, 3],
    );
  });
});

test('a workspace with no tokens keeps none', async () => {
  await withMigrated(async (db) => {
    const draft = makeWorkspaceDraft({ secrets: makeWorkspaceSecrets({ trackerToken: '' }) });
    const kept = await new DbWorkspaces(db, new Sealer(makeKey())).firstOr(draft);
    const { rows } = await sql<{ secrets: string | null }>`SELECT secrets FROM workspaces`.execute(db);
    assert.deepEqual([kept.secrets, rows], [{ trackerToken: '', timeOffAddress: '' }, [{ secrets: null }]]);
  });
});

test('tokens sealed with another key stop the start', async () => {
  await withMigrated(async (db) => {
    await new DbWorkspaces(db, new Sealer(makeKey(1))).firstOr(makeWorkspaceDraft());
    const refused = await new DbWorkspaces(db, new Sealer(makeKey(2))).firstOr(makeWorkspaceDraft()).then(
      () => new Error('kept'),
      (error: unknown) => error,
    );
    assert.ok(refused instanceof Error);
    assert.match(
      refused.message,
      /^the workspace's tokens were sealed with another key: put back the copy's key file \(VIKHA_KEY_FILE\) it was made with$/u,
    );
    assert.match(String(refused.cause), /Unsupported state or unable to authenticate data/u);
  });
});

test('a start that finds another start keeping the first workspace waits for it and reads that workspace', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    let isSettled = false;
    const waited = async (): Promise<void> => {
      if (isSettled) return;
      const { rows } = await sql<{ waiting: boolean }>`
        SELECT exists(SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted) AS waiting`.execute(db);
      if (rows[0]?.waiting !== true) await waited();
    };
    const { other, read } = await db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('workspaces'))`.execute(trx);
      const settings = JSON.stringify(makeWorkspaceSettings());
      const { rows } = await sql<{ id: string }>`
        INSERT INTO workspaces (name, settings) VALUES ('Acme', ${settings}::jsonb) RETURNING id`.execute(trx);
      const reading = store.firstOr(makeWorkspaceDraft({ name: 'Lumen Works' })).finally(() => {
        isSettled = true;
      });
      await waited();
      return { other: rows[0]?.id, read: reading };
    });
    assert.deepEqual([(await read).id, (await read).name], [other, 'Acme']);
  });
});

test('a team kept in the workspace is read back as the team, and a workspace without one has nobody', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const { id } = await store.firstOr(makeWorkspaceDraft());
    const before = await new DbTeam(db, id).read();
    await store.keepTeam(id, makeTeamToml());
    const after = await new DbTeam(db, id).read();
    const again = await store.firstOr(makeWorkspaceDraft());
    assert.deepEqual(
      [
        before.members,
        after.timezone,
        after.members.map((member) => [member.id, member.weekHours]),
        again.settings.team,
      ],
      [[], 'Europe/Kyiv', [['dev-1', 30]], makeTeamToml()],
    );
  });
});
