// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each person's own first workspace (#245), on a real PostgreSQL as the app's role: Acme and Lumen Works in one
 * database, Lumen owned by Nadia, Omar active in Acme and invited to Lumen, Zora invited to Lumen only, Pat a member of
 * Acme who left; the people a workspace's team names; every workspace a person belongs to; and a workspace read by its
 * id.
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
import { seatOf } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { makeKey, makeWorkspaceSettings } from '../workspaces.ts';
import { queriesOf, twoWorkspaces, withMigrated } from './databases.ts';

/** The person kept as a member of the workspace in this state. */
async function keepMember(db: Kysely<Database>, workspace: string, who: [string, MemberState]): Promise<void> {
  const member = workspaceMember({ email: makeEmail(who[0]), person: null, role: 'member', state: who[1] });
  await new DbMembers(db, assert.fail).change(workspace, seatOf({ member, by: makeEmail('nadia'), note: 'set' }));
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
      ...emails.map((email) => belonging.allOf(email)),
      belonging.allOf(emails[0]?.toUpperCase() ?? ''),
    ]);
    assert.deepEqual(
      firsts.map(([first]) => first ?? null),
      [lumen, acme, null, null, null, lumen],
    );
  });
});

test("a workspace is its owner's by the account beside their name too, first among theirs, and nobody else's", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await plantPeople(db);
    await sql`UPDATE workspaces SET settings = settings || jsonb_build_object('ownerAccount', ${makeEmail('omar')}::text)
      WHERE id = ${lumen}::uuid`.execute(db);
    const belonging = new DbBelonging(db);
    const all = await Promise.all(['nadia', 'Omar', 'zora'].map((name) => belonging.allOf(makeEmail(name))));
    assert.deepEqual(all, [[lumen, acme], [lumen, acme], []]);
  });
});

test("AC6: a workspace is its owner's by the name given back to them too, first among that name's, and nobody else's", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await plantPeople(db);
    await sql`UPDATE workspaces SET settings = settings || jsonb_build_object('ownerName', ${makeEmail('omar')}::text)
      WHERE id = ${lumen}::uuid`.execute(db);
    const belonging = new DbBelonging(db);
    const all = await Promise.all(['Omar', 'zora'].map((name) => belonging.allOf(makeEmail(name))));
    assert.deepEqual(all, [[lumen, acme], []]);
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

/** The workspace's team naming these people by email, as its settings keep it. */
async function nameOnTeam(db: Kysely<Database>, workspace: string, emails: readonly string[]): Promise<void> {
  const people = JSON.stringify(emails.map((email) => ({ email })));
  await sql`UPDATE workspaces SET settings = settings || jsonb_build_object('team', jsonb_build_object('person',
    ${people}::jsonb)) WHERE id = ${workspace}::uuid`.execute(db);
}

test("AC1: someone a workspace's team names, with no member's row, belongs to it; one whose row says otherwise does not", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await plantPeople(db);
    await nameOnTeam(db, lumen, [makeEmail('Dana').toUpperCase(), makeEmail('zora')]);
    await nameOnTeam(db, acme, [makeEmail('pat')]);
    const belonging = new DbBelonging(db);
    const found = await Promise.all(['dana', 'zora', 'pat'].map((name) => belonging.allOf(makeEmail(name))));
    assert.deepEqual(found, [[lumen], [], []]);
  });
});

test('AC1: every workspace a person belongs to is listed, the ones they own first, each group the oldest first', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await plantPeople(db);
    await nameOnTeam(db, lumen, [makeEmail('omar')]);
    const belonging = new DbBelonging(db);
    const all = await Promise.all(['nadia', 'omar', 'zora'].map((name) => belonging.allOf(makeEmail(name))));
    assert.deepEqual(all, [[lumen, acme], [acme], []]);
  });
});

test('one workspace asked about alone answers for each person as the list of all of theirs does, whatever they are in it', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await plantPeople(db);
    await nameOnTeam(db, lumen, [makeEmail('Dana').toUpperCase(), makeEmail('zora')]);
    await sql`UPDATE workspaces SET settings = settings || jsonb_build_object('ownerAccount', ${makeEmail('ola')}::text,
      'ownerName', ${makeEmail('mira')}::text) WHERE id = ${lumen}::uuid`.execute(db);
    const belonging = new DbBelonging(db);
    const asked = async (name: string): Promise<unknown[]> => {
      const all = await belonging.allOf(makeEmail(name));
      const alone = [await belonging.isIn(acme, makeEmail(name)), await belonging.isIn(lumen, makeEmail(name))];
      return [name, alone, [all.includes(acme), all.includes(lumen)]];
    };
    const names = ['nadia', 'Nadia', 'ola', 'mira', 'dana', 'omar', 'zora', 'pat', 'lena'];
    assert.deepEqual(await Promise.all(names.map(asked)), [
      ['nadia', [true, true], [true, true]],
      ['Nadia', [true, true], [true, true]],
      ['ola', [false, true], [false, true]],
      ['mira', [false, true], [false, true]],
      ['dana', [false, true], [false, true]],
      ['omar', [true, false], [true, false]],
      ['zora', [false, false], [false, false]],
      ['pat', [false, false], [false, false]],
      ['lena', [false, false], [false, false]],
    ]);
  });
});

test('every workspace a person belongs to is read in one query, for one workspace as for two', async () => {
  await withMigrated(async (db) => {
    await plantPeople(db);
    const read = (name: string): Promise<number> =>
      queriesOf(db, (counting) => new DbBelonging(counting).allOf(makeEmail(name)));
    assert.deepEqual([await read('omar'), await read('nadia')], [1, 1]);
  });
});
