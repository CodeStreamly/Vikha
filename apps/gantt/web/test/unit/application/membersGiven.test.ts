// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Members told with the roles they were given: how GanttApp is shown them, and what a save of its forms sends back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MemberChange, MemberRole, WorkspaceMember } from '../../../../design-system/index.d.ts';
import { MembersKeeper, ownRow } from '../../../src/application/members.ts';
import { readingOf } from '../../../src/application/rolesKept.ts';
import type { MembersStore, TeamMember } from '../../../src/application/teamPorts.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makeSignedInPerson } from '../../signingIn.ts';
import { makeGiven, makeRole, makeTeamMember } from '../../teamRoles.ts';

const { GanttRoles } = await openDesignSystem();

/** «Guest», a client's role of the workspace's own. */
const GUEST = makeRole({ id: 'guest', from: 'client', name: 'Guest', client: true });

/** Dana with «Site lead» on the site, an exception kept with it. */
function makeLead(over: Partial<TeamMember> = {}): TeamMember {
  const except = [{ projects: ['site'], can: { payments: { do: ['see' as const], whose: 'projects' as const } } }];
  const given = makeGiven({ roles: [{ role: 'site-lead', projects: ['site'] }], except });
  return makeTeamMember({ role: 'site-lead', access: { projects: ['site'], except }, given, ...over });
}

/** The keeper over this one member with the workspace's roles, as read, and what it sends. */
async function openKeeper(member: TeamMember) {
  const sent: Pick<TeamMember, 'role' | 'access' | 'state'>[] = [];
  const fields = new Set<string>();
  const listed = { members: [member], roles: [makeRole(), GUEST] };
  const store: MembersStore = {
    list: () => Promise.resolve(listed),
    save: (kept) => {
      Object.keys(kept).forEach((field) => fields.add(field));
      const { role, access, state } = kept;
      sent.push({ role, access, state });
      return Promise.resolve(listed);
    },
  };
  const keeper = new MembersKeeper(store, readingOf(GanttRoles));
  const [shown] = await keeper.read();
  assert.ok(shown !== undefined, 'nobody is listed');
  return { keeper, sent, shown, fields };
}

/** What is sent once the form gives this member these roles, or changes them in another way; the refusal, when refused. */
async function sentAfter(
  member: TeamMember,
  change: (shown: WorkspaceMember) => WorkspaceMember,
  action: MemberChange['action'] = 'member.edit',
): Promise<unknown> {
  const { keeper, sent, shown } = await openKeeper(member);
  const said = { action, comment: '', summary: 'Dana' };
  const why: unknown = await keeper.save(change(shown), said).then(
    () => null,
    (error: unknown) => (error instanceof Error ? error.name : error),
  );
  return why ?? sent[0];
}

/** The form's change that gives these roles, the exceptions left as they are. */
function giving(...roles: MemberRole[]): (shown: WorkspaceMember) => WorkspaceMember {
  const space = { roles: [makeRole(), GUEST] };
  return (shown) => GanttRoles.edit.give(space, shown, roles, shown.except ?? []);
}

void test('a member is shown by the word, the roles and the exceptions they were given; the viewer’s own row too', async () => {
  const { shown, keeper } = await openKeeper(makeLead());
  const { given } = makeLead();
  const row = { person: 'dev-1', role: 'member', ...{ roles: given?.roles, except: given?.except, state: 'active' } };
  assert.deepEqual([shown, keeper.roles()], [row, [makeRole(), GUEST]]);
  assert.deepEqual(ownRow(makeSignedInPerson({ member: 'dev-1', rights: makeLead() })), row);
});

void test('a save carries the record the server keeps, and nothing of what it told beside it', async () => {
  const { keeper, shown, fields } = await openKeeper(makeLead());
  await keeper.save({ ...shown, state: 'left' }, { action: 'member.delete', comment: '', summary: 'Dana' });
  assert.deepEqual([...fields].sort(), ['access', 'email', 'person', 'role', 'state']);
});

void test('AC4: any role of the team the workspace has may be given, and an exception kept before stays with it', async () => {
  const { except } = makeLead().access;
  assert.deepEqual(await sentAfter(makeTeamMember(), giving({ role: 'site-lead', projects: ['pier'] })), {
    ...{ role: 'site-lead', access: { projects: ['pier'] }, state: 'active' },
  });
  assert.deepEqual(await sentAfter(makeLead(), giving({ role: 'manager', projects: 'all' })), {
    ...{ role: 'manager', access: { areas: {}, except, projects: 'all' }, state: 'active' },
  });
});

void test('two roles, none and a client’s one, ready or the workspace’s own, are refused before anything is sent', async () => {
  const [lead, member] = [
    { role: 'site-lead', projects: ['site'] },
    { role: 'member', projects: ['site'] },
  ];
  const given = [[lead, member], [], [{ role: 'guest', projects: ['site'] }], [{ role: 'client', projects: ['site'] }]];
  const told = await Promise.all(given.map((roles) => sentAfter(makeTeamMember(), giving(...roles))));
  assert.deepEqual(told, Array<string>(4).fill('NotKeptError'));
});

void test('one removed keeps what they have as it is kept, a client’s role and an exception included', async () => {
  const guest = makeTeamMember({
    ...{ role: 'guest', access: { projects: ['site'] } },
    given: makeGiven({ word: 'client', roles: [{ role: 'guest', projects: ['site'] }] }),
  });
  const leave = (shown: WorkspaceMember): WorkspaceMember => ({ ...shown, state: 'left' });
  const sent = [makeLead(), guest].map((one) => sentAfter(one, leave, 'member.delete'));
  assert.deepEqual(await Promise.all(sent), [
    { role: 'site-lead', access: makeLead().access, state: 'left' },
    { role: 'guest', access: { projects: ['site'] }, state: 'left' },
  ]);
});

void test('AC5: one brought back after their role went is sent as they are kept, with no role made up for them', async () => {
  const left = makeLead({
    role: 'gone',
    state: 'left',
    given: makeGiven({ roles: [{ role: 'gone', projects: ['site'] }] }),
  });
  const back = (shown: WorkspaceMember): WorkspaceMember => ({
    ...GanttRoles.edit.back({ roles: [makeRole()] }, shown),
    state: 'active',
  });
  assert.equal(
    back({ person: 'dev-1', role: 'member', roles: [{ role: 'gone', projects: 'all' }], state: 'left' }).roleGone,
    true,
  );
  assert.deepEqual(await sentAfter(left, back, 'member.restore'), {
    ...{ role: 'gone', access: left.access, state: 'active' },
  });
});

void test('the roles the session told stand until a list tells them, and one that tells none leaves them', async () => {
  const looking = { ...makeSignedInPerson(), roles: [makeRole()] };
  const lists = [{ members: [] }, { members: [], roles: [GUEST] }];
  const list: MembersStore['list'] = () => Promise.resolve(lists.shift() ?? { members: [] });
  const keeper = new MembersKeeper({ list, save: list }, readingOf(GanttRoles), looking);
  const told = [keeper.roles()];
  await keeper.read();
  told.push(keeper.roles());
  await keeper.read();
  told.push(keeper.roles());
  assert.deepEqual(told, [[makeRole()], [makeRole()], [GUEST]]);
  assert.equal(new MembersKeeper({ list, save: list }, readingOf(GanttRoles)).roles(), null);
});
