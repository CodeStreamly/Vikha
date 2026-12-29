// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The moment a member was invited and whether they ever came in, on a real PostgreSQL: an invitation sent sets the
 * moment, sent again sets it anew, and a save of their role or rights alone leaves it; nobody comes in by being invited.
 *
 * @remarks
 * Dana, who came in, stands beside Omar in every workspace here, her address before his.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberState } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { SeatsKept } from '../../src/application/ports.ts';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeEmail } from '../factories.ts';
import { makeSentInvitation } from '../inviting.ts';
import { seatOf } from '../memoryMembers.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';

/** A moment long gone, which an invitation is put back to. */
const LONG_AGO = '2026-01-01T00:00:00Z';

/** Keep the person of this name in this state, given by Nadia: whether they had ever come in before. */
async function kept(db: Kysely<Database>, workspace: string, [name, state]: [string, MemberState]): Promise<boolean> {
  const came: boolean[] = [];
  const member = workspaceMember({ email: makeEmail(name), person: null, role: 'finance', state });
  const seat = seatOf({ member, by: makeEmail('nadia'), note: '' });
  const judge = ({ hasComeIn }: SeatsKept) => {
    came.push(hasComeIn);
    return member;
  };
  await new DbMembers(db, assert.fail).change(workspace, { ...seat, judge });
  return came[0] ?? false;
}

/** When Omar was invited, in words: never, long ago or lately. */
async function invitedAt(db: Kysely<Database>, workspace: string): Promise<string | undefined> {
  const { rows } = await sql<{ moment: string }>`SELECT CASE WHEN invited_at IS NULL THEN 'never'
      WHEN invited_at = ${LONG_AGO}::timestamptz THEN 'long ago' ELSE 'lately' END AS moment
    FROM workspace_members WHERE workspace_id = ${workspace}::uuid AND email = ${makeEmail('omar')}`.execute(db);
  return rows[0]?.moment;
}

/** Run over a workspace Dana came into. */
function withDana(body: (db: Kysely<Database>, workspace: string) => Promise<void>): Promise<void> {
  return withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await kept(db, acme, ['dana', 'active']);
    await body(db, acme);
  });
}

test('the moment of an invitation stays through a save of who is still invited, and is a new one once sent again', async () => {
  await withDana(async (db, acme) => {
    const invitations = new DbInvitations(db);
    await invitations.send(acme, makeSentInvitation('one'));
    const sent = await invitedAt(db, acme);
    await sql`UPDATE workspace_members SET invited_at = ${LONG_AGO}::timestamptz`.execute(db);
    await kept(db, acme, ['omar', 'invited']);
    const saved = await invitedAt(db, acme);
    await invitations.send(acme, makeSentInvitation('two'));
    assert.deepEqual([sent, saved, await invitedAt(db, acme)], ['lately', 'long ago', 'lately']);
  });
});

test('one given a role with no invitation has no moment of one, and one invited later has it from then', async () => {
  await withDana(async (db, acme) => {
    await kept(db, acme, ['omar', 'active']);
    const given = await invitedAt(db, acme);
    await kept(db, acme, ['omar', 'left']);
    await kept(db, acme, ['omar', 'invited']);
    assert.deepEqual([given, await invitedAt(db, acme)], ['never', 'lately']);
  });
});

test('one invited again and again who never joined has never come in, whoever else has', async () => {
  await withDana(async (db, acme) => {
    const came: boolean[] = [];
    for (const state of ['invited', 'left', 'invited', 'left', 'invited'] as const)
      came.push(await kept(db, acme, ['omar', state]));
    assert.deepEqual([came, await kept(db, acme, ['dana', 'active'])], [[false, false, false, false, false], true]);
  });
});
