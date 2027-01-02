// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team is asked for a few times by every request, so a server brings it from the database once, and again only when
 * its workspace was written since, by whichever server.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { DbTeam } from '../../src/infrastructure/database/team.ts';
import { bytesCounted } from './bytesRead.ts';
import { copyWorkspaceId, withWorkspace } from './databases.ts';

/** How many bytes the database sends while a call runs. */
const bytesOf = bytesCounted();

/** How many people the company has: a team of so many weighs more than a reading may bring. */
const MANY = 100;

/** What a reading that brings no team may bring: a version, and what PostgreSQL says around it. */
const LITTLE = 1_000;

/** The statement that puts so many people of this name on every team. */
const teamed = (
  name: string,
) => sql`UPDATE workspaces SET settings = jsonb_set(settings, '{team}', jsonb_build_object('person',
  (SELECT jsonb_agg(jsonb_build_object('name', ${name}::text || ' ' || n, 'account', 'dev-' || n))
    FROM generate_series(1, ${MANY}::int) AS n)))`;

test('a team read again brings nothing of it, until its workspace is written: then all of it once', async () => {
  await withWorkspace(async (db) => {
    await teamed('Dana').execute(db);
    const team = new DbTeam(db, await copyWorkspaceId(db));
    const [first, again] = [await bytesOf(() => team.read()), await bytesOf(() => team.read())];
    await teamed('Omar').execute(db);
    const written = await bytesOf(() => team.read());
    const { members } = await team.read();
    assert.deepEqual(
      [first, again, written].map((bytes) => bytes < LITTLE),
      [false, true, false],
    );
    assert.deepEqual([members.length, members[0]?.name], [MANY, 'Omar 1']);
  });
});
