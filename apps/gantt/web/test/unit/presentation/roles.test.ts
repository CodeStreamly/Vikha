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
import type { GanttDataShape, WorkspaceMember, WorkspaceRole } from '../../../../design-system/index.d.ts';
import { RoleRefusedError, type OnRoleSave } from '../../../src/application/roles.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan, reporter } from '../../fixtures.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { makeWorkspaceView } from '../../settingUp.ts';
import { makeSignedInHere } from '../../signingIn.ts';
import { fakeTeam, makeRole } from '../../teamRoles.ts';

const design = await openDesignSystem();

/** What GanttApp hands «Roles»: the data they are drawn from, and the save the form calls. */
interface RolesPart {
  readonly data: GanttDataShape;
  readonly edit?: { readonly onSave: OnRoleSave } | null;
}

/** Whether the bundle has the part. */
function hasPart(value: object): value is { RolesRows: (props: RolesPart) => unknown } {
  return 'RolesRows' in value;
}

/** What the part is given at each draw, nothing drawn in its place. */
function hearPart(): { last: RolesPart | null } {
  if (!hasPart(design)) throw new Error('The design system has no RolesRows');
  const heard: { last: RolesPart | null } = { last: null };
  design.RolesRows = (props) => {
    heard.last = props;
    return null;
  };
  return heard;
}

const heard = hearPart();

/** What the part was given last. */
function given(): RolesPart {
  assert.ok(heard.last !== null, 'the settings show no roles');
  return heard.last;
}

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
  return { ...page, team };
}

/** The change of a role as its form tells it. */
function makeChange(action: 'role.add' | 'role.remove', over: { seen?: WorkspaceRole; to?: string } = {}) {
  return { action, comment: '', summary: 'Site lead', ...over };
}

/** Dana with this role on the site alone, as the form gives it over the workspace's roles. */
function givenDana({ members = [], ...space }: GanttDataShape, role: string): WorkspaceMember {
  const dana = members.find(({ person }) => person === 'dev-1');
  assert.ok(dana !== undefined, 'the list has no Dana');
  return design.GanttRoles.edit.give(space, dana, [{ role, projects: ['site'] }], []);
}

void test('AC3, AC5: a role is made, given to a person and taken away, and its people get the one named', async () => {
  const server = fakeTeam();
  const page = await openSettings('roles', server);
  await page.settled(async () => given().edit?.onSave(makeRole({ id: 'draft' }), makeChange('role.add')));
  const made = given().data.roles;
  const { onMemberSave, roles } = page.team.state();
  await onMemberSave(givenDana(given().data, 'role-1'), { action: 'member.edit', comment: '', summary: 'Dana' });
  await page.leave();
  const access = await openSettings('access', server);
  const read = access.words();
  await access.leave();
  const again = await openSettings('roles', server);
  const seen = makeRole({ id: 'role-1' });
  await again.settled(async () => given().edit?.onSave(seen, makeChange('role.remove', { seen, to: 'manager' })));
  await again.leave();
  assert.deepEqual([made, roles, given().data.roles], [[seen], [seen], []]);
  assert.match(read, /dev-1Site lead/u);
  assert.deepEqual(
    given().data.members?.map(({ roles }) => roles),
    [[], [{ role: 'manager', projects: ['site'] }]],
  );
});

void test('AC7: a role the server refuses is refused in the design system’s words, and nobody is read again', async () => {
  const cause = new RoleRefusedError('There is one', { kind: 'name-taken', field: 'name' });
  const store = { change: () => Promise.reject(cause) };
  const again = () => Promise.reject(new Error('unused'));
  const { onRoleSave } = roleSaving({ again }, { store, words: window.Vikha, reporter: reporter() });
  const message = window.Vikha.GanttI18n.make('en').t('roles.err.taken');
  await assert.rejects(Promise.resolve(onRoleSave(makeRole(), makeChange('role.add'))), { message, cause });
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
  const bare = withMembers({ data: emptyPlan('2026-12-03') }, { members: [], roles, onMemberSave });
  assert.equal('onRoleSave' in bare, false);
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
