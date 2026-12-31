// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team a server holds: brought once, asked about at each reading by the version it was read of, and brought again
 * only when the workspace was written since.
 *
 * @remarks
 * The database is a script here; what PostgreSQL brings is in `test/integration/teamReadOnce.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import type { TeamToml } from '../../src/domain/team.ts';
import { DbTeam } from '../../src/infrastructure/database/team.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeSeedTeam } from '../copying.ts';
import { makeTeamToml } from '../workspaces.ts';

/** A workspace whose row is at a version and holds a team (null: none), and how often the team was brought. */
function makeRow(team: TeamToml | null) {
  const row = { version: '(0,1) 700', team, brought: 0 };
  const { db } = scriptedDatabase((_, values) => {
    if (values.includes(row.version)) return [{ version: row.version, team: null }];
    row.brought += 1;
    return [{ version: row.version, team: row.team }];
  });
  return { row, source: new DbTeam(db, randomUUID()) };
}

test('a team is brought once however often it is read, and again once the workspace was written', async () => {
  const { row, source } = makeRow(makeSeedTeam());
  const [first, second] = [await source.read(), await source.read()];
  const before = row.brought;
  Object.assign(row, { version: '(0,2) 701', team: makeTeamToml() });
  const third = (await source.read()).members.map(({ name }) => name);
  assert.deepEqual([second, before, third, row.brought], [first, 1, ['Dana'], 2]);
  assert.notDeepEqual(
    first.members.map(({ name }) => name),
    third,
  );
});

test('a workspace that holds no team has nobody on it, at each reading', async () => {
  const { source } = makeRow(null);
  const read = [await source.read(), await source.read()];
  assert.deepEqual(
    read.map(({ members }) => members),
    [[], []],
  );
});
