// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Team and access» as GanttApp's props: the members in its data with their save, nothing while the server gave none. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceMember as ServerMember } from '@vikha/domain';
import type { GanttAppProps, WorkspaceMember } from '../../../../design-system/index.d.ts';
import { emptyPlan } from '../../../src/domain/plan.ts';
import { openTeam, refreshing, withMembers } from '../../../src/presentation/members.ts';
import { MembersKeeper } from '../../../src/application/members.ts';
import type { MembersStore } from '../../../src/application/teamPorts.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { asTold } from '../../inviting.ts';

/** GanttApp's props with the empty plan of 3 Dec 2026, refreshing refused. */
function makeProps(): GanttAppProps {
  return { data: emptyPlan('2026-12-03'), onRefresh: () => Promise.reject(new Error('unused')) };
}

/** Dana, a finance member. */
function makeMember(): WorkspaceMember {
  return { person: 'dev-1', role: 'finance', state: 'active' };
}

void test('the members go into the data GanttApp draws, with the save that changes one', async () => {
  const saved: WorkspaceMember[] = [];
  const props = withMembers(makeProps(), {
    members: [makeMember()],
    onMemberSave: (member) => {
      saved.push(member);
      return Promise.resolve(member);
    },
  });
  await props.onMemberSave?.(makeMember(), { action: 'member.edit', comment: '', summary: '' });
  assert.deepEqual([props.data?.members, saved], [[makeMember()], [makeMember()]]);
});

void test('AC1: «Invite» goes to GanttApp with the members, and not without them', () => {
  const onMemberSave = (): Promise<WorkspaceMember> => Promise.reject(new Error('unused'));
  const onInvite = () => Promise.reject(new Error('unused'));
  const given = [[makeMember()], null].map((members) => withMembers(makeProps(), { members, onMemberSave, onInvite }));
  assert.deepEqual(
    given.map((props) => props.onInvite),
    [onInvite, undefined],
  );
});

void test('members the server could not give, or props with no plan yet, are left as they were', () => {
  const props = makeProps();
  const { data: _plan, ...bare } = makeProps();
  const onMemberSave = (): Promise<WorkspaceMember> => Promise.reject(new Error('unused'));
  assert.deepEqual(
    [
      withMembers(props, { members: null, onMemberSave }) === props,
      withMembers(bare, { members: [], onMemberSave }) === bare,
    ],
    [true, true],
  );
});

void test('a refreshed plan has the members the host has then, and stays as read while the server gave none', async () => {
  const onRefresh = () => Promise.resolve({ data: emptyPlan('2026-12-03'), mirrorAsOf: '2026-12-03T19:40' });
  const onMemberSave = (): Promise<WorkspaceMember> => Promise.reject(new Error('unused'));
  assert.deepEqual(
    [
      await refreshing({ onRefresh, team: () => ({ members: null, onMemberSave }) })(),
      await refreshing({ onRefresh, team: () => ({ members: [makeMember()], onMemberSave }) })(),
    ],
    [
      { data: emptyPlan('2026-12-03'), mirrorAsOf: '2026-12-03T19:40' },
      { data: { ...emptyPlan('2026-12-03'), members: [makeMember()] }, mirrorAsOf: '2026-12-03T19:40' },
    ],
  );
});

/** The server's members, one after another as they are read, each with Dana in this role; every save is kept. */
function fakeStore(...roles: ServerMember['role'][]): MembersStore {
  const email = makeEmail();
  const member = (role: ServerMember['role']): ServerMember[] => [
    { email, person: 'dev-1', role, access: {}, state: 'active' },
  ];
  return {
    list: () => Promise.resolve({ members: member(roles.shift() ?? 'owner') }),
    save: (saved) => Promise.resolve({ members: [saved] }),
  };
}

/** The roles «Team and access» shows; null when it shows no members. */
function rolesIn(team: ReturnType<typeof openTeam>): (string | undefined)[] | null {
  return team.state().members?.map((member) => member.role) ?? null;
}

void test('«Team and access» shows the members read, then those a save left, then those read again once taken up', async () => {
  const team = openTeam(new MembersKeeper(fakeStore('member', 'finance', 'client'), asTold), reporter(), true);
  const shown = [rolesIn(team)];
  await team.opened;
  shown.push(rolesIn(team));
  const change = { action: 'member.edit', comment: '', summary: '' } as const;
  const saved = await team.state().onMemberSave({ ...makeMember(), role: 'manager' }, change);
  shown.push(rolesIn(team));
  const take = await team.again();
  shown.push(rolesIn(team));
  take();
  shown.push(rolesIn(team));
  assert.deepEqual([saved.role, shown], ['manager', [null, ['member'], ['finance'], ['finance'], ['client']]]);
});

void test('members the person was not given are never asked for again', async () => {
  const team = openTeam(new MembersKeeper(fakeStore('member'), asTold), reporter(), false);
  await team.opened;
  (await team.again())();
  assert.equal(rolesIn(team), null);
});
