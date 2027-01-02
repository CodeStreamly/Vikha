// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a person's list reads of many workspaces, each part of all of them in one statement, and each one's own alone. */
import assert from 'node:assert/strict';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import type { ListedRead } from '../../src/application/listPorts.ts';
import { DbSeats } from '../../src/infrastructure/database/seats.ts';
import { makeSeat } from '../changingRoles.ts';
import { makeEmail } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeTeammate, makeTeamToml } from '../workspaces.ts';

/** The ids of Acme, Lumen Works, and one that is no workspace's any more. */
const [ACME, LUMEN, GONE] = ['a', 'b', 'c'].map((digit) => `${digit.repeat(8)}-0000-4000-8000-000000000000`);

/** A row of this workspace's own role, a client's or not. */
function makeRoleRow(workspace: string | undefined, isClient: boolean): UnknownRow {
  return { workspace_id: workspace, key: 'R-1', name: 'Guests', can: {}, is_client: isClient, made_from: null };
}

/** What a statement of each table is answered with. */
const ROWS: Readonly<Record<string, UnknownRow[]>> = {
  workspaces: [
    { id: ACME, keeping: '2026-12-07', team: makeTeamToml({ person: [makeTeammate()] }) },
    { id: LUMEN, keeping: '', team: null },
  ],
  workspace_members: [
    { ...makeSeat('dana', { role: 'R-1' }), workspace_id: LUMEN },
    { ...makeSeat('nadia', { role: 'manager' }), workspace_id: ACME },
    { ...makeSeat('omar'), workspace_id: LUMEN },
  ],
  workspace_roles: [makeRoleRow(ACME, false), makeRoleRow(LUMEN, true)],
  workspace_visits: [{ workspace_id: LUMEN, last_on: '2026-12-05' }],
};

/** The database that answers so, and what Dana's list reads of these ids there. */
async function readOf(ids: readonly (string | undefined)[]): Promise<{
  readonly asked: ReturnType<typeof scriptedDatabase>['asked'];
  readonly read: ReadonlyMap<string, ListedRead>;
}> {
  const { db, asked } = scriptedDatabase((text) => ROWS[/ from "(\w+)"/u.exec(text)?.[1] ?? ''] ?? []);
  const read = await new DbSeats(db).among(
    ids.map((id) => id ?? ''),
    makeEmail('dana'),
  );
  return { asked, read };
}

/** What was read, told shortly: the keeping, the team's names, the members' emails, the roles' marks, the day. */
function told({ keeping, team, members, roles, lastIn }: ListedRead): readonly unknown[] {
  const names = [team.members.map(({ name }) => name), members.map(({ email }) => email)];
  return [keeping, ...names, roles.map(({ client }) => client === true), lastIn];
}

test('each workspace is read with its own team, members, roles and day, and one there is not is left out', async () => {
  const { read } = await readOf([ACME, LUMEN, GONE]);
  assert.deepEqual(
    [...read].map(([id, one]) => [id, told(one)]),
    [
      [ACME, ['2026-12-07', ['Omar'], [makeEmail('nadia')], [false], null]],
      [LUMEN, ['', [], [makeEmail('dana'), makeEmail('omar')], [true], '2026-12-05']],
    ],
  );
});

test('each part of them is asked of all of them in one statement, and of nothing that is no id', async () => {
  const { asked } = await readOf([ACME, 'acme-1', LUMEN]);
  assert.deepEqual(
    asked.map(({ values }) => values),
    [
      [ACME, LUMEN],
      [ACME, LUMEN],
      [ACME, LUMEN],
      [ACME, LUMEN, makeEmail('dana')],
    ],
  );
});

test('nothing is asked where there is no workspace to ask about', async () => {
  assert.deepEqual((await readOf(['acme-1'])).asked, []);
});
