// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's members on a real PostgreSQL: a person's role, rights and state are kept by their email, a later
 * change replaces them and says who made it and why, each workspace reads only its own, and a delete of the workspace
 * takes them.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { sql } from 'kysely';
import { test } from 'vitest';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { withMigrated } from './databases.ts';

/** The id of a workspace the copy does not hold. */
function makeOtherWorkspaceId(): string {
  return '00000000-0000-4000-8000-000000000000';
}

/** Omar as finance, seeing only the site project, changed by Nadia. */
function makeOmarChange(): Parameters<DbMembers['keep']>[1] {
  return {
    member: workspaceMember({
      email: makeEmail('omar'),
      person: 'omar',
      role: 'finance',
      access: { areas: { money: 'view' }, projects: ['site'] },
    }),
    by: makeEmail('nadia'),
    note: 'books the invoices',
  };
}

test('a member is kept by their email, read back as kept, and a later change replaces it with who and why', async () => {
  await withMigrated(async (db) => {
    const workspace = await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft());
    const store = new DbMembers(db);
    const id = workspace?.id ?? '';
    await store.keep(id, makeOmarChange());
    const first = await store.kept(id);
    await store.keep(id, { ...makeOmarChange(), member: { ...makeOmarChange().member, state: 'left' }, note: 'gone' });
    const { rows } = await sql<{
      changed_by: string;
      change_note: string;
      changed: boolean;
    }>`SELECT changed_by, change_note, updated_at IS NOT NULL AS changed FROM workspace_members`.execute(db);
    assert.deepEqual(
      [first, (await store.kept(id)).map((member) => member.state), rows],
      [[makeOmarChange().member], ['left'], [{ changed_by: makeEmail('nadia'), change_note: 'gone', changed: true }]],
    );
  });
});

test('another workspace reads none of them, and the workspace’s delete takes them', async () => {
  await withMigrated(async (db) => {
    const workspaces = new DbWorkspaces(db, new Sealer(makeKey()));
    const workspace = await workspaces.keepFirst(makeWorkspaceDraft());
    const store = new DbMembers(db);
    await store.keep(workspace?.id ?? '', makeOmarChange());
    const other = await store.kept(makeOtherWorkspaceId());
    await workspaces.wipe(workspace?.id ?? '');
    const { rows } = await sql<{ count: string }>`SELECT count(*)::text AS count FROM workspace_members`.execute(db);
    assert.deepEqual([other, rows], [[], [{ count: '0' }]]);
  });
});

test('the owner is never kept as a row: the database refuses the role', async () => {
  await withMigrated(async (db) => {
    const workspace = await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft());
    const owner = {
      ...makeOmarChange(),
      member: workspaceMember({ email: makeEmail('zoe'), person: null, role: 'owner' }),
    };
    await assert.rejects(new DbMembers(db).keep(workspace?.id ?? '', owner), /workspace_members_role_check/);
  });
});
