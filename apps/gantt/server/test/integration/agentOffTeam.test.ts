// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person taken off a workspace's team, on a real PostgreSQL: where that leaves them no way into it, the AI clients they
 * let in there end, so being put back opens it to none of them.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { TeamToml } from '../../src/domain/team.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { seatOf } from '../memoryMembers.ts';
import { makeCodePlace } from '../access.ts';
import { makeEmail, makeIssuedToken } from '../factories.ts';
import { makeKey, makeTeamToml } from '../workspaces.ts';
import { withMigrated } from './databases.ts';
import { dana, digestOf, inBoth, makeOmar, NOW } from './letIn.ts';

/** The team of the people with these emails. */
function teamOf(...emails: readonly string[]): TeamToml {
  return makeTeamToml({ person: emails.map((email) => ({ name: 'Someone', account: email, email })) });
}

/** Keep this team in the workspace. */
function keepTeam(db: Kysely<Database>, workspace: string, team: TeamToml): Promise<void> {
  return new DbWorkspaces(db, new Sealer(makeKey())).keepTeam(workspace, team);
}

/** Dana named under this key of the workspace's settings. */
async function nameDana(db: Kysely<Database>, workspace: string, key: string): Promise<void> {
  await sql`update workspaces set settings = settings || jsonb_build_object(${key}::text, ${makeEmail()}::text)
    where id = ${workspace}::uuid`.execute(db);
}

test('AC6, AC7: one taken off the team and put back finds no client there; those of others stay', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    await client.into([makeCodePlace({ workspace: lumen, person: makeOmar() })], 5);
    await nameDana(db, acme, 'owner');
    const { digest } = await client.asked([dana(acme), dana(lumen)]);
    await keepTeam(db, lumen, teamOf(makeEmail(), makeEmail('omar')));
    const before = await client.stands();
    await keepTeam(db, lumen, teamOf(makeEmail('omar')));
    await client.whole.rotate(digestOf(2), [makeIssuedToken(3)], NOW);
    await keepTeam(db, lumen, teamOf(makeEmail(), makeEmail('omar')));
    assert.deepEqual(
      [before, await client.stands(), await client.worksIn(3), (await client.whole.code(digest))?.places.length],
      [
        ['Acme propose Dana', 'Lumen Works read Dana', 'Lumen Works read Omar'],
        ['Acme propose Dana', 'Lumen Works read Omar'],
        1,
        1,
      ],
    );
  });
});

/** Dana kept as a member of the workspace. */
async function keepDana(db: Kysely<Database>, workspace: string): Promise<void> {
  const member = workspaceMember({ email: makeEmail(), person: null, role: 'member' });
  await new DbMembers(db, assert.fail).change(workspace, seatOf({ member, by: makeEmail('nadia'), note: '' }));
}

test.each<[string, (db: Kysely<Database>, workspace: string) => Promise<void>, TeamToml]>([
  ['a member of her own', keepDana, teamOf()],
  ['its owner', (db, workspace) => nameDana(db, workspace, 'owner'), teamOf()],
  ['its owner by her account', (db, workspace) => nameDana(db, workspace, 'ownerAccount'), teamOf()],
  ['its owner by the name given back', (db, workspace) => nameDana(db, workspace, 'ownerName'), teamOf()],
  ['on the team in capitals', () => Promise.resolve(), teamOf(makeEmail().toUpperCase())],
])('one who stays %s keeps the clients they let in', async (_, stay, team) => {
  await withMigrated(async (db) => {
    const { client, lumen } = await inBoth(db);
    await stay(db, lumen);
    await keepTeam(db, lumen, team);
    assert.deepEqual(await client.stands(), ['Acme propose Dana', 'Lumen Works read Dana']);
  });
});

test('a client nobody is named for, on a copy without sign-in, stays whatever the team is', async () => {
  await withMigrated(async (db) => {
    const { client, lumen } = await inBoth(db);
    await sql`update agent_grants set person_email = null, person_name = null`.execute(db);
    await keepTeam(db, lumen, teamOf());
    assert.equal((await client.grants()).length, 2);
  });
});
