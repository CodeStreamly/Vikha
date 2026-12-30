// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Roles» in the real GanttApp over a server in memory: a role made, given to a person and taken away, the save there
 * only while the server keeps roles, and each refusal in the design system's words.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import { emptyPlan } from '../../../src/domain/plan.ts';
import { MembersKeeper } from '../../../src/application/members.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import { readingOf } from '../../../src/application/rolesKept.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { openTeam, refreshing, withMembers } from '../../../src/presentation/members.ts';
import { roleRefusal, roleSaving } from '../../../src/presentation/roles.ts';
import type { GanttDataShape, MemberChange, WorkspaceMember, WorkspaceRole } from '../../../../design-system/index.d.ts';
import type { OnRoleSave } from '../../../src/application/roles.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan, reporter } from '../../fixtures.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { makeWorkspaceView } from '../../settingUp.ts';
import { makeSignedInHere } from '../../signingIn.ts';
import { fakeTeam, makeRole } from '../../teamRoles.ts';

const design = await openDesignSystem();

/** What GanttApp hands «Roles» and «Team and access», the saves the parts call. */
interface Heard {
  roles: { readonly data: GanttDataShape; readonly edit?: { readonly onSave: OnRoleSave } | null } | null;
  team: {
    readonly data: GanttDataShape;
    readonly edit?: { readonly onSave: (m: WorkspaceMember, change: MemberChange) => Promise<unknown> } | null;
  } | null;
}

/** Whether the bundle has both parts. */
function hasParts(value: object): value is { RolesRows: (props: never) => unknown; TeamAccess: (props: never) => unknown } {
  return 'RolesRows' in value && 'TeamAccess' in value;
}

/** What the two parts are given at each draw, nothing drawn in their place. */
function hearParts(): Heard {
  if (!hasParts(design)) throw new Error('The design system has no RolesRows');
  const heard: Heard = { roles: null, team: null };
  design.RolesRows = (props: NonNullable<Heard['roles']>) => {
    heard.roles = props;
    return null;
  };
  design.TeamAccess = (props: NonNullable<Heard['team']>) => {
    heard.team = props;
    return null;
  };
  return heard;
}

const heard = hearParts();

/** The settings open on this part over the server, for the owner. */
async function openSettings(on: 'roles' | 'access', server: ReturnType<typeof fakeTeam>) {
  window.location.hash = `#/portfolio?setup=workspace:${on}`;
  const page = await makePressedPage(design);
  stretchBrowser();
  const team = openTeam(new MembersKeeper(server.members, readingOf(design.GanttRoles)), reporter(), true);
  await team.opened;
  const saving = roleSaving(team, { store: server.roles, words: window.Vikha, reporter: reporter() });
  const setup = workspaceSetupProps(setupOf(makeWorkspaceView(), null), () => Promise.reject(new Error('unused')));
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render: page.draw }) } }),
    workspace: () => setup,
    team: () => ({ ...team.state(), ...saving }),
    signedIn: makeSignedInHere({ member: 'pm-1' }),
  });
  await page.settled(() => {
    draw({ plan: plan(), strip: '', state: 'ready' }, {});
    return Promise.resolve();
  });
  return page;
}

/** The change of a role as its form tells it. */
function makeChange(action: 'role.add' | 'role.remove', over: { seen?: WorkspaceRole; to?: string } = {}) {
  return { action, comment: '', summary: 'Site lead', ...over };
}

void test('AC3, AC5: a role is made, given to a person and taken away, and its people get the one named', async () => {
  const server = fakeTeam();
  const roles = await openSettings('roles', server);
  await roles.settled(async () => heard.roles?.edit?.onSave(makeRole({ id: 'draft' }), makeChange('role.add')));
  assert.deepEqual(heard.roles?.data.roles, [makeRole({ id: 'role-1' })]);
  await roles.leave();
  const access = await openSettings('access', server);
  const dana = heard.team?.data.members?.find(({ person }) => person === 'dev-1');
  console.log('DBG', heard.team===null, JSON.stringify(heard.team?.data.members), access.words().slice(0,900));
  assert.ok(dana !== undefined && heard.team !== null);
  const given = design.GanttRoles.edit.give(heard.team.data, dana, [{ role: 'role-1', projects: ['site'] }], []);
  await access.settled(async () => heard.team?.edit?.onSave(given, { action: 'member.edit', comment: '', summary: 'Dana' }));
  await access.leave();
  const has = (await server.members.list()).members.map(({ role }) => role);
  const again = await openSettings('roles', server);
  const removed = makeRole({ id: 'role-1' });
  await again.settled(async () =>
    heard.roles?.edit?.onSave(removed, makeChange('role.remove', { seen: removed, to: 'manager' })),
  );
  const shown = heard.roles.data.members?.map((member) => member.roles);
  await again.leave();
  assert.deepEqual([has, heard.roles.data.roles], [['owner', 'role-1'], []]);
  assert.deepEqual(shown, [[], [{ role: 'manager', projects: ['site'] }]]);
});

void test('the save is there with the members and the roles alone; the roles go in for one who reads no members', () => {
  const [onRoleSave, onMemberSave]: [OnRoleSave, () => Promise<WorkspaceMember>] = [
    (role) => Promise.resolve(role),
    () => Promise.reject(new Error('unused')),
  ];
  const roles = [makeRole()];
  const drawn = [
    { members: [], roles },
    { members: [], roles: null },
    { members: null, roles },
  ].map((team) => withMembers({ data: emptyPlan('2026-12-03') }, { ...team, onRoleSave, onMemberSave }));
  assert.deepEqual(
    drawn.map((one) => [one.onRoleSave === onRoleSave, one.data?.roles, one.data?.members]),
    [
      [true, roles, []],
      [false, undefined, []],
      [false, roles, undefined],
    ],
  );
});

void test('a refreshed plan keeps the roles there are', async () => {
  const onRefresh = () => Promise.resolve({ data: emptyPlan('2026-12-03'), mirrorAsOf: '2026-12-03T19:40' });
  const onMemberSave = (): Promise<WorkspaceMember> => Promise.reject(new Error('unused'));
  const team = () => ({ members: null, roles: [makeRole()], onMemberSave });
  assert.deepEqual((await refreshing({ onRefresh, team })()).data.roles, [makeRole()]);
});

void test('AC7: each refusal the design system has a sentence for is said in it, any other in none', () => {
  const refusals = [
    { kind: 'empty', field: 'name' },
    { kind: 'name-taken', field: 'name' },
    { kind: 'right', field: null },
    { kind: 'gone', field: 'from' },
    { kind: 'empty', field: 'to' },
    { kind: 'long', field: 'name' },
    { kind: 'teams', field: 'can' },
  ];
  const keys = ['roles.err.name', 'roles.err.taken', 'roles.err.over', 'roles.err.from', 'access.pickRole'];
  const said = refusals.map((refusal) => roleRefusal(window.Vikha, refusal));
  assert.deepEqual(said, [...keys.map((key) => window.Vikha.GanttI18n.make('en').t(key)), null, null]);
  assert.equal(new Set(said).size, 6);
  assert.equal(keys.includes(said[0] ?? ''), false);
});
