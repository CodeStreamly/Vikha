// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each person's own first workspace (#245), on a real PostgreSQL as the app's role: Acme and Lumen Works in one
 * database, Lumen owned by Nadia, Omar active in Acme and invited to Lumen, Zora invited to Lumen only, Pat a member of
 * Acme who left; and a workspace read by its id.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberState } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { DbBelonging } from '../../src/infrastructure/database/belonging.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makeKey, makeWorkspaceSettings } from '../workspaces.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';

/** The person kept as a member of the workspace in this state. */
async function keepMember(db: Kysely<Database>, workspace: string, who: [string, MemberState]): Promise<void> {
  const member = workspaceMember({ email: makeEmail(who[0]), person: null, role: 'member', state: who[1] });
  await new DbMembers(db).keep(workspace, { member, by: makeEmail('nadia'), note: 'set' });
}

/** Acme and Lumen Works with their people: Lumen's owner Nadia, Omar in Acme and invited to Lumen, Zora invited, Pat gone. */
async function plantPeople(db: Kysely<Database>): Promise<[string, string]> {
  const [acme, lumen] = await twoWorkspaces(db);
  await sql`UPDATE workspaces SET settings = settings || jsonb_build_object('owner', ${makeEmail('nadia')}::text)
    WHERE id = ${lumen}::uuid`.execute(db);
  await keepMember(db, acme, ['omar', 'active']);
  await keepMember(db, lumen, ['omar', 'invited']);
  await keepMember(db, acme, ['nadia', 'active']);
  await keepMember(db, acme, ['pat', 'left']);
  await keepMember(db, lumen, ['zora', 'invited']);
  return [acme, lumen];
}

test("a person's own first workspace is the oldest they own, else the oldest they are an active member of, else none", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await plantPeople(db);
    const belonging = new DbBelonging(db);
    const emails = ['nadia', 'omar', 'pat', 'zora', 'dana'].map((name) => makeEmail(name));
    const firsts = await Promise.all([
      ...emails.map((email) => belonging.firstOf(email)),
      belonging.firstOf(emails[0]?.toUpperCase() ?? ''),
    ]);
    assert.deepEqual(firsts, [lumen, acme, null, null, null, lumen]);
  });
});

test('a workspace is read by its id, and an id that is not one reads none without asking the database to cast it', async () => {
  await withMigrated(async (db) => {
    const [, lumen] = await twoWorkspaces(db);
    await sql`UPDATE workspaces SET settings = ${JSON.stringify(makeWorkspaceSettings())}::jsonb
      WHERE id = ${lumen}::uuid`.execute(db);
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const read = [await store.byId(lumen), await store.byId('not-a-workspace')];
    assert.deepEqual(
      read.map((workspace) => workspace?.name ?? null),
      ['Lumen Works', null],
    );
  });
});
