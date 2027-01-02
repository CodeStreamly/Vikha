// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person's list reads of their workspaces, on a real PostgreSQL: of all of them together, each one's own alone,
 * in the same number of statements for two of them and for twelve.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { WorkspaceSwitcher } from '../../src/application/switcher.ts';
import { ownSignIn } from '../../src/copySignIn.ts';
import { copyOver } from '../../src/servedCopy.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSeats } from '../../src/infrastructure/database/seats.ts';
import { DbVisits } from '../../src/infrastructure/database/visits.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { MemoryFeed } from '../changing.ts';
import { makeEmail } from '../factories.ts';
import { ratesOver } from '../rates.ts';
import { folder, KeptReports } from '../serving.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeKey, makeTeammate, makeTeamToml, makeWorkspaceSettings } from '../workspaces.ts';
import { queriesOf, twoWorkspaces, withMigrated } from './databases.ts';
import { keepRole } from './keptRoles.ts';

/** This many workspaces of Nadia's more, with Dana a member of each: their ids. */
async function nadias(db: Kysely<Database>, many: number): Promise<string[]> {
  const settings = JSON.stringify(makeWorkspaceSettings({ origin: 'made', owner: makeEmail('nadia') }));
  const { rows } = await sql<{ id: string }>`WITH made AS (INSERT INTO workspaces (name, address, settings)
      SELECT 'Studio', 'studio-' || ${many}::int || '-' || n, ${settings}::jsonb
      FROM generate_series(1, ${many}::int) AS n RETURNING id)
    INSERT INTO workspace_members (workspace_id, email, role, state, changed_by)
      SELECT id, ${makeEmail()}, 'member', 'active', ${makeEmail('nadia')} FROM made RETURNING workspace_id AS id`.execute(
    db,
  );
  return rows.map(({ id }) => id);
}

/** The statements Nadia's list takes, asked for this many times by one server, and how many it lists. */
async function listedTimes(db: Kysely<Database>, times: number): Promise<{ statements: number; rows: number }> {
  const held = [{ person: makeSignedIn({ email: makeEmail('nadia') }), email: null, name: null, entered: [] }];
  let rows = 0;
  const statements = await queriesOf(db, async (counting) => {
    const [env, reporter] = [{ CACHE_DIR: folder() }, new KeptReports()];
    const own = await ownSignIn(env, counting, reporter);
    const copy = await copyOver(env, counting, { own, rates: ratesOver(), feed: new MemoryFeed(), reporter });
    for (let n = 0; n < times; n += 1) rows = (await new WorkspaceSwitcher(copy).rows(held, null)).length;
  });
  return { statements, rows };
}

/** The statements of a list whose workspaces this server holds already, and how many it lists. */
async function heldListed(db: Kysely<Database>): Promise<readonly [statements: number, rows: number]> {
  const [once, twice] = [await listedTimes(db, 1), await listedTimes(db, 2)];
  return [twice.statements - once.statements, twice.rows];
}

test('the seats of many workspaces are read in the same number of statements for two and for twelve', async () => {
  await withMigrated(async (db) => {
    const ids = await nadias(db, 12);
    const read = (those: readonly string[]): Promise<number> =>
      queriesOf(db, (counting) => new DbSeats(counting).among(those, makeEmail()));
    assert.deepEqual([await read(ids.slice(0, 2)), await read(ids)], [4, 4]);
  });
});

test('each workspace is read with its own keeping, team, members, roles and day', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    await store.keepTeam(acme, makeTeamToml({ person: [makeTeammate()] }));
    await keepRole(db, lumen, { id: 'R-1', name: 'Guests', can: {}, client: true });
    await new DbVisits(db).keep(lumen, makeEmail(), '2026-12-07');
    const read = await new DbSeats(db).among([lumen, acme], makeEmail());
    const [one, other] = [read.get(acme), read.get(lumen)];
    assert.deepEqual(
      [one?.keeping, one?.team.members.map(({ name }) => name), one?.roles, one?.lastIn],
      [await store.keepingOf(acme), ['Omar'], [], null],
    );
    assert.deepEqual(
      [other?.keeping, other?.team.members, other?.roles.map(({ client }) => client), other?.lastIn],
      [await store.keepingOf(lumen), [], [true], '2026-12-07'],
    );
  });
});

test('the list of a person’s workspaces takes the same number of statements for two of them and for twelve', async () => {
  await withMigrated(async (db) => {
    await nadias(db, 2);
    const few = await heldListed(db);
    await nadias(db, 10);
    const many = await heldListed(db);
    assert.deepEqual(
      [few, many],
      [
        [5, 2],
        [5, 12],
      ],
    );
  });
}, 60_000);
