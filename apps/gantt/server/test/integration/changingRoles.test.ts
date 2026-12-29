// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of a workspace's role on a real PostgreSQL: the role, the seats of who had it and its line in the history are
 * kept together or not at all, of two at once the second is judged on what the first left, and another workspace's roles
 * and people never move.
 */
import assert from 'node:assert/strict';
import { readyRole, type Role } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { roleChanged, type RoleAsked } from '../../src/domain/changingRoles.ts';
import { RoleChangedError } from '../../src/domain/roleRefusals.ts';
import { changeMember } from '../../src/domain/seatChanges.ts';
import { openedToMaker } from '../../src/infrastructure/database/makerAccess.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import {
  makeAdded,
  makeBack,
  makeChangedReady,
  makeEdited,
  makeJudging,
  makeOwnRole,
  makeRemoved,
  makeRoleChange,
  makeSeat,
  SEEN,
} from '../changingRoles.ts';
import { makeEmail } from '../factories.ts';
import { seatOf } from '../memoryMembers.ts';
import { rollBack, twoWorkspaces, withMigrated } from './databases.ts';
import { assertNoWayBack, makeAgain } from './goingBack.ts';
import { keepRole } from './keptRoles.ts';
import { untilWaiting } from './waiting.ts';

/** The migrations of a role by its id, and of the history of the roles. */
const [BY_ID, LOG] = ['20261228165432_member_role_by_id.sql', '20261228165434_workspace_role_log.sql'];

/** The change by the owner, Nadia, as the store keeps it in this workspace. */
function kept(db: Kysely<Database>, workspace: string, asked: RoleAsked, id = 'R-1'): Promise<Role> {
  const change = makeRoleChange(asked.action, ({ roles, members }) =>
    roleChanged(makeJudging(roles, members), { by: makeEmail('nadia'), asked, fresh: () => id }),
  );
  return new DbMembers(db, assert.fail).roles.change(workspace, change);
}

/** Somebody given a role by Nadia, judged on what is kept then. */
function given(db: Kysely<Database>, workspace: string, role: string): Promise<unknown> {
  const member = makeSeat('omar', { role, access: { projects: ['site'] } });
  return new DbMembers(db, assert.fail).change(workspace, {
    ...{ email: member.email, by: makeEmail('nadia'), note: '' },
    judge: ({ roles, members, hasComeIn }) =>
      changeMember({ ...makeJudging(roles, members), hasComeIn }, makeEmail('nadia'), member),
  });
}

/** Acme, which keeps a role of its own. */
async function withOwnRole(db: Kysely<Database>): Promise<{ acme: string; own: Role }> {
  const [[acme], own] = [await twoWorkspaces(db), makeOwnRole()];
  await keepRole(db, acme, own);
  return { acme, own };
}

/** Keep these seats as they are. */
async function seated(db: Kysely<Database>, workspace: string, ...seats: ReturnType<typeof makeSeat>[]): Promise<void> {
  const store = new DbMembers(db, assert.fail);
  for (const member of seats) await store.change(workspace, seatOf({ member, by: makeEmail('nadia'), note: '' }));
}

/** The lines of the workspace's history of roles, in the order they were made. */
async function linesOf(db: Kysely<Database>, workspace: string): Promise<unknown[]> {
  const rows = await db
    .selectFrom('workspace_role_log')
    .select(['action', 'role', 'by_person', 'agent', 'summary', 'comment', 'role_before', 'moved_to', 'holders'])
    .where('workspace_id', '=', workspace)
    .orderBy('created_at')
    .execute();
  return rows.map((row) => Object.values(row));
}

test('AC3, AC4: a role made, changed and a ready one brought back are kept, each with its line', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [store, ready] = [new DbMembers(db, assert.fail), makeChangedReady({ costs: SEEN })];
    const added = await kept(db, acme, makeAdded());
    const edited = await kept(db, acme, makeEdited(added, { name: 'Finance eye', can: { costs: SEEN } }));
    const changed = await kept(db, acme, makeEdited(readyRole('member'), { can: ready.can }));
    const held = await store.roles.kept(acme);
    await kept(db, acme, makeBack(changed));
    const said = [makeEmail('nadia'), null, 'Changed a role', ''];
    assert.deepEqual(
      [held.map(({ id }) => id), await store.roles.kept(acme), await store.roles.kept(lumen)],
      [['member', 'R-1'], [{ ...edited, from: 'member' }], []],
    );
    assert.deepEqual(await linesOf(db, acme), [
      ['role.add', 'R-1', ...said, null, null, null],
      ['role.edit', 'R-1', ...said, JSON.parse(JSON.stringify(added)), null, null],
      ['role.edit', 'member', ...said, JSON.parse(JSON.stringify(readyRole('member'))), null, null],
      ['role.back', 'member', ...said, JSON.parse(JSON.stringify(changed)), null, null],
    ]);
  });
});

test('a copy of the client’s role is a client’s too, a copy of another is not', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await kept(db, acme, makeAdded({ from: 'client', name: 'Buyer' }));
    await kept(db, acme, makeAdded(), 'R-2');
    const roles = await new DbMembers(db, assert.fail).roles.kept(acme);
    assert.deepEqual(
      roles.map(({ id, client }) => [id, client]),
      [
        ['R-1', true],
        ['R-2', undefined],
      ],
    );
  });
});

test('AC5: a removed role’s people get the other in the same change, one who left too, and nobody else moves', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const own = makeOwnRole();
    await keepRole(db, acme, own);
    await keepRole(db, lumen, own);
    const seat = makeSeat('omar', { role: 'R-1', access: { projects: ['site'], areas: { log: 'none' } } });
    await seated(db, acme, seat, makeSeat('lee', { role: 'R-1', state: 'left' }), makeSeat('dana'));
    await seated(db, lumen, seat);
    await kept(db, acme, makeRemoved(own, 'finance'));
    const store = new DbMembers(db, assert.fail);
    const rolesOf = async (id: string): Promise<unknown> =>
      (await store.kept(id)).map(({ role, state }) => [role, state]);
    assert.deepEqual(
      [await rolesOf(acme), await rolesOf(lumen), await store.roles.kept(acme), (await store.roles.kept(lumen)).length],
      [
        [
          ['member', 'active'],
          ['finance', 'left'],
          ['finance', 'active'],
        ],
        [['R-1', 'active']],
        [],
        1,
      ],
    );
    const [line] = await db.selectFrom('workspace_role_log').select(['moved_to', 'holders']).execute();
    assert.deepEqual(line, { moved_to: 'finance', holders: [makeEmail('lee'), makeEmail('omar')] });
  });
});

test('AC5: what was set by hand over a removed role stays as an exception on the projects it was on', async () => {
  await withMigrated(async (db) => {
    const { acme, own } = await withOwnRole(db);
    await seated(db, acme, makeSeat('omar', { role: 'R-1', access: { projects: ['site'], areas: { log: 'none' } } }));
    await kept(db, acme, makeRemoved(own, 'finance'));
    const [omar] = await new DbMembers(db, assert.fail).kept(acme);
    assert.deepEqual(
      [omar?.access.projects, omar?.access.areas, omar?.access.except?.length],
      [['site'], undefined, 1],
    );
  });
});

test('a change that is refused keeps nothing, and another workspace’s role is one that is not there', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await keepRole(db, lumen, makeOwnRole());
    const store = new DbMembers(db, assert.fail);
    await assert.rejects(kept(db, acme, makeEdited(makeOwnRole(), { can: {} })), RoleChangedError);
    await assert.rejects(kept(db, acme, makeRemoved(makeOwnRole())), RoleChangedError);
    assert.deepEqual(
      [await linesOf(db, acme), await store.roles.kept(acme), (await store.roles.kept(lumen)).map(({ can }) => can)],
      [[], [], [makeOwnRole().can]],
    );
  });
});

test('of two changes of a role at once the second is told that it changed', async () => {
  await withMigrated(async (db) => {
    const { acme, own } = await withOwnRole(db);
    const both = Promise.all([
      kept(db, acme, makeEdited(own, { can: { costs: SEEN } })),
      kept(db, acme, makeEdited(own, { can: { risks: SEEN } })),
    ]);
    await assert.rejects(both, RoleChangedError);
    assert.equal((await linesOf(db, acme)).length, 1);
  });
});

test('AC5: a role removed while somebody is given it leaves nobody with a role that is gone', async () => {
  await withMigrated(async (db) => {
    const { acme, own } = await withOwnRole(db);
    const ended = await Promise.allSettled([kept(db, acme, makeRemoved(own)), given(db, acme, 'R-1')]);
    const store = new DbMembers(db, assert.fail);
    const [roles, members] = [await store.roles.kept(acme), await store.kept(acme)];
    assert.deepEqual(
      [ended.filter(({ status }) => status === 'rejected').length, roles.length === members.length],
      [1, true],
    );
  });
});

test('AC5: a project somebody makes while their role is moved to another stays open to them', async () => {
  await withMigrated(async (db) => {
    const { acme, own } = await withOwnRole(db);
    await seated(db, acme, makeSeat('omar', { role: 'R-1', access: { projects: ['site'] } }));
    const moving = await db.transaction().execute(async (trx) => {
      await openedToMaker({ db: trx, scope: scopeFor(acme) }, makeEmail('omar'), { id: 'pier', name: 'Pier' });
      const moved = kept(db, acme, makeRemoved(own, 'finance'));
      await untilWaiting(trx);
      return { moved };
    });
    await moving.moved;
    const [omar] = await new DbMembers(db, assert.fail).kept(acme);
    assert.deepEqual([omar?.role, omar?.access.projects], ['finance', ['site', 'pier']]);
  });
});

test('a role by its id is not taken back while somebody has one, and their row stays as it is', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await seated(db, acme, makeSeat('omar', { role: 'R-1', access: { projects: ['site'] } }));
    const message = 'workspace_members holds 1 member(s) whose role or exceptions the version before does not read';
    await assertNoWayBack(db, BY_ID, message);
    const before = await new DbMembers(db, assert.fail).kept(acme);
    await db.updateTable('workspace_members').set({ role: 'finance' }).execute();
    await rollBack(db, LOG);
    await rollBack(db, BY_ID);
    await makeAgain(db, BY_ID);
    const after = await new DbMembers(db, assert.fail).kept(acme);
    assert.deepEqual(
      [before, after].map(([seat]) => [seat?.role, seat?.access]),
      [
        ['R-1', { projects: ['site'] }],
        ['finance', { projects: ['site'] }],
      ],
    );
  });
}, 120_000);

test('the history of the roles is not taken back while it holds a line', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await kept(db, acme, makeAdded());
    await assertNoWayBack(db, LOG, 'workspace_role_log holds 1 line(s); the history of the roles would be lost');
    assert.equal((await linesOf(db, acme)).length, 1);
  });
});

test('a line of the history is refused without the role before it, or with people of a role that was not removed', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const line = (action: string, before: string | null, holders: string | null): Promise<unknown> =>
      sql`INSERT INTO workspace_role_log (workspace_id, role, by_person, action, summary, role_before, holders)
        VALUES (${acme}::uuid, 'R-1', 'nadia', ${action}, 'Changed', ${before}::jsonb, ${holders}::jsonb)`.execute(db);
    await assert.rejects(line('role.edit', null, null), /workspace_role_log_before_known/);
    await assert.rejects(line('role.edit', '{}', '[]'), /workspace_role_log_removal_told/);
  });
});
