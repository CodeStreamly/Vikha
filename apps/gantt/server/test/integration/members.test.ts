// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's members on a real PostgreSQL: a person's role, rights and state are kept by their email, a later
 * change replaces them and says who made it and why, each workspace reads only its own, and a delete of the workspace
 * takes them.
 *
 * @remarks
 * So its roles are kept; what one opens that is not known here opens nothing and is told once.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberState, type WorkspaceMember } from '@vikha/domain';
import type { SeatsKept } from '../../src/application/ports.ts';
import { sql } from 'kysely';
import { test } from 'vitest';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { seatOf, type MemberKept } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { rollBackThrough, twoWorkspaces, withMigrated } from './databases.ts';
import { assertNoWayBack, makeAgain } from './goingBack.ts';
import { keepRole } from './keptRoles.ts';
import { GIVING } from '../rights.ts';

/** The migration of the roles. */
const ROLES = '20261228100226_workspace_roles.sql';

/** The role that gives and takes roles, as it is read back: copied from none. */
const KEPT = { ...GIVING, from: undefined };

/** The id of a workspace the copy does not hold. */
function makeOtherWorkspaceId(): string {
  return '00000000-0000-4000-8000-000000000000';
}

/** Omar as finance, seeing only the site project, changed by Nadia. */
function makeOmarChange(): MemberKept {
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
    const store = new DbMembers(db, assert.fail);
    const id = workspace?.id ?? '';
    await store.change(id, seatOf(makeOmarChange()));
    const first = await store.kept(id);
    await store.change(
      id,
      seatOf({ ...makeOmarChange(), member: { ...makeOmarChange().member, state: 'left' }, note: 'gone' }),
    );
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

/** Omar's state each time, as he is kept and sent by the owner in turn: what each change found and left. */
async function omarSent(store: DbMembers, workspace: string, states: readonly MemberState[]): Promise<unknown[]> {
  const told: unknown[] = [];
  for (const state of states) {
    const judge = ({ members, hasComeIn }: SeatsKept): WorkspaceMember => {
      told.push([members.map((one) => one.state), hasComeIn]);
      return { ...makeOmarChange().member, state };
    };
    await store.change(workspace, { ...seatOf(makeOmarChange()), judge });
  }
  return told;
}

test('a change is judged on the row as kept, which says whether its person ever came in', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const store = new DbMembers(db, assert.fail);
    assert.deepEqual(
      [
        await omarSent(store, acme, ['active', 'left', 'left']),
        await omarSent(store, lumen, ['invited', 'left', 'left']),
      ],
      [
        [
          [[], false],
          [['active'], true],
          [['left'], true],
        ],
        [
          [[], false],
          [['invited'], false],
          [['left'], false],
        ],
      ],
    );
  });
});

test('one who had come in without an invitation still had once a new one is taken back', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const sent = ['active', 'left', 'invited', 'left', 'left'] as const;
    const came = [
      [[], false],
      [['active'], true],
      [['left'], true],
      [['invited'], true],
      [['left'], true],
    ];
    assert.deepEqual(await omarSent(new DbMembers(db, assert.fail), acme, sent), came);
  });
});

test('of two changes of one seat at once, the second is judged on what the first left, with a row or without', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const store = new DbMembers(db, assert.fail);
    const both = async (): Promise<number[]> => {
      const seen: number[] = [];
      const judge = ({ members }: SeatsKept): WorkspaceMember => {
        const { projects: kept = [] } = members[0]?.access ?? {};
        const projects = kept === 'all' ? [] : kept;
        seen.push(projects.length);
        return { ...makeOmarChange().member, access: { projects: [...projects, `pier-${String(projects.length)}`] } };
      };
      const change = (): Promise<unknown> => store.change(acme, { ...seatOf(makeOmarChange()), judge });
      await Promise.all([change(), change()]);
      return seen;
    };
    assert.deepEqual(
      [await both(), await both()],
      [
        [0, 1],
        [2, 3],
      ],
    );
  });
});

test('a change its judgement refuses keeps nothing', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const store = new DbMembers(db, assert.fail);
    const judge = (): never => {
      throw new Error('not yours to change');
    };
    await assert.rejects(store.change(acme, { ...seatOf(makeOmarChange()), judge }), /not yours to change/);
    assert.deepEqual(await store.kept(acme), []);
  });
});

test('another workspace reads none of them, and the workspace’s delete takes them', async () => {
  await withMigrated(async (db) => {
    const workspaces = new DbWorkspaces(db, new Sealer(makeKey()));
    const workspace = await workspaces.keepFirst(makeWorkspaceDraft());
    const store = new DbMembers(db, assert.fail);
    await store.change(workspace?.id ?? '', seatOf(makeOmarChange()));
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
    await assert.rejects(
      new DbMembers(db, assert.fail).change(workspace?.id ?? '', seatOf(owner)),
      /workspace_members_role_check/,
    );
  });
});

test('the roles a workspace keeps are read back by their ids, another’s never, and its delete takes them', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const store = new DbMembers(db, assert.fail);
    const agency = { id: 'R-1', name: 'Agency', can: { reports: { do: ['see'], whose: 'projects' } } } as const;
    const copied = { ...GIVING, id: 'R-0', from: 'manager' };
    await keepRole(db, acme, { ...agency, client: true });
    await keepRole(db, acme, copied);
    await keepRole(db, lumen, GIVING);
    const before = [await store.roles.kept(acme), await store.roles.kept(lumen)];
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    assert.deepEqual(
      [before, await store.roles.kept(acme), await store.roles.kept(lumen)],
      [[[copied, { ...agency, client: true, from: undefined }], [KEPT]], ...[[], [KEPT]]],
    );
  });
});

test('what a kept role opens that is not known here opens nothing, and is told once however often it is read', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const said: string[] = [];
    const store = new DbMembers(db, (line) => said.push(line));
    const row = { do: ['see', 'approve'], whose: 'projects' };
    await keepRole(db, acme, { id: 'R-1', name: 'Later', can: { plan: row, wages: row } });
    const [role] = await store.roles.kept(acme);
    await store.roles.kept(acme);
    assert.deepEqual(
      [role?.can, said.map((line) => line.split(', ').length), said[0]?.includes('role R-1')],
      [{ plan: { do: ['see'], whose: 'projects' } }, [2], true],
    );
  });
});

test('a workspace keeps a role once, and never one called the owner', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await keepRole(db, acme, GIVING);
    await assert.rejects(keepRole(db, acme, GIVING), /workspace_roles_workspace_id_key_key/);
    await assert.rejects(keepRole(db, acme, { ...GIVING, id: 'owner' }), /workspace_roles_key_check/);
  });
});

test('the roles’ migration is not taken back while a role is kept, and is once none is', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await keepRole(db, acme, GIVING);
    await assertNoWayBack(db, ROLES, 'workspace_roles holds 1 role(s); what each opens would be lost');
    const kept = await new DbMembers(db, assert.fail).roles.kept(acme);
    await db.deleteFrom('workspace_roles').execute();
    await rollBackThrough(db, ROLES);
    await makeAgain(db, ROLES);
    assert.deepEqual([kept, await new DbMembers(db, assert.fail).roles.kept(acme)], [[KEPT], []]);
  });
}, 120_000);
