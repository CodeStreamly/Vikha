// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Team and access» on the page: the server's members as GanttApp shows them (by their place on the team), and a
 * change GanttApp reports sent as the person's access by their email, with why.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceMember as ServerMember } from '@vikha/domain';
import { MembersKeeper, openMembers } from '../../../src/application/members.ts';
import { NoAccessError } from '../../../src/application/noAccess.ts';
import type { MembersStore } from '../../../src/application/teamPorts.ts';
import { readingOf } from '../../../src/application/rolesKept.ts';
import { outcomesOf } from '../../calls.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { asTold } from '../../inviting.ts';

const { GanttRoles } = await openDesignSystem();

/** A server member: Dana on the team as `dev-1`, a member, unless told otherwise. */
function makeServerMember(over: Partial<ServerMember> = {}): ServerMember {
  return { email: 'dana@acme.example', person: 'dev-1', role: 'member', access: {}, state: 'active', ...over };
}

/** A store over these members that keeps every save and answers the list after it. */
function fakeMembers(kept: ServerMember[], fails = false): MembersStore & { saved: [ServerMember, string][] } {
  const saved: [ServerMember, string][] = [];
  return {
    saved,
    list: () => (fails ? Promise.reject(new Error('offline')) : Promise.resolve({ members: [...kept] })),
    save: (member, note) => {
      saved.push([member, note]);
      return Promise.resolve({ members: kept.map((one) => (one.email === member.email ? member : one)) });
    },
  };
}

void test('AC1: members are shown by their place on the team; one off the team by their email', async () => {
  const store = fakeMembers([
    makeServerMember({ email: 'nadia@acme.example', person: 'pm-1', role: 'owner' }),
    makeServerMember(),
    makeServerMember({ email: 'omar@acme.example', person: null, state: 'invited' }),
  ]);
  assert.deepEqual(await new MembersKeeper(store, asTold).read(), [
    { person: 'pm-1', role: 'owner', access: {}, state: 'active' },
    { person: 'dev-1', role: 'member', access: {}, state: 'active' },
    { person: null, email: 'omar@acme.example', role: 'member', access: {}, state: 'invited' },
  ]);
});

void test('a role of the workspace’s own, from a server that tells no word for it, is shown as a member’s', async () => {
  const store = fakeMembers([makeServerMember({ role: 'site-lead' })]);
  const [dana] = await new MembersKeeper(store, asTold).read();
  assert.deepEqual(dana, { person: 'dev-1', role: 'member', access: {}, state: 'active' });
});

void test('a change is sent as the person’s access by their email, with its summary as why, and the kept one returned', async () => {
  const store = fakeMembers([makeServerMember()]);
  const keeper = new MembersKeeper(store, asTold);
  await keeper.read();
  const saved = await keeper.save(
    { person: 'dev-1', role: 'finance', access: { areas: { money: 'view' } }, state: 'active' },
    { action: 'member.edit', comment: '', summary: 'Dana: role — Finance' },
  );
  assert.deepEqual(
    [store.saved, saved],
    [
      [[makeServerMember({ role: 'finance', access: { areas: { money: 'view' } } }), 'Dana: role — Finance']],
      { person: 'dev-1', role: 'finance', access: { areas: { money: 'view' } }, state: 'active' },
    ],
  );
});

void test('a save sends the role and the projects chosen in the form, and nothing of an access it cannot keep', async () => {
  const store = fakeMembers([makeServerMember()]);
  const keeper = new MembersKeeper(store, readingOf(GanttRoles));
  const listed = await keeper.read();
  const given = ['finance', 'client'].flatMap((role) =>
    listed.map((dana) => GanttRoles.edit.give({}, dana, [{ role, projects: ['pier'] }], [])),
  );
  const change = { action: 'member.edit', comment: '', summary: 'Dana changed' } as const;
  const told = await outcomesOf(given, (member) => keeper.save(member, change));
  const kept = { role: 'finance', access: { projects: ['pier'] } } as const;
  assert.deepEqual(store.saved, [[makeServerMember(kept), 'Dana changed']]);
  assert.deepEqual(told, ['read', 'Vikha keeps one role of the team for a person yet; nothing was changed']);
});

void test('a comment, when given, is the why; a person the server did not list is refused', async () => {
  const store = fakeMembers([makeServerMember()]);
  const keeper = new MembersKeeper(store, asTold);
  await keeper.read();
  await keeper.save(
    { person: 'dev-1', role: 'member', state: 'left' },
    { action: 'member.delete', comment: 'moved on', summary: 'Dana removed' },
  );
  await assert.rejects(
    keeper.save(
      { person: 'dev-9', role: 'member', state: 'active' },
      { action: 'member.edit', comment: '', summary: '' },
    ),
    { message: 'dev-9 is not in the workspace’s list' },
  );
  assert.deepEqual(store.saved, [[makeServerMember({ state: 'left' }), 'moved on']]);
});

void test('a change of one invited since the last read is kept: the server lists them already', async () => {
  const listed = [makeServerMember()];
  const store = fakeMembers(listed);
  const keeper = new MembersKeeper(store, asTold);
  await keeper.read();
  const invited = makeServerMember({ email: makeEmail('omar'), person: null, state: 'invited' });
  listed.push(invited);
  const row = { person: null, email: makeEmail('omar'), role: 'finance', state: 'invited' } as const;
  const saved = await keeper.save(row, { action: 'member.edit', comment: '', summary: 'Omar: role — Finance' });
  assert.deepEqual(
    [store.saved, saved],
    [[[{ ...invited, role: 'finance' }, 'Omar: role — Finance']], { ...row, access: {} }],
  );
});

void test('a list the server cannot give is reported, and no «Team and access» is offered', async () => {
  const kept = reporter();
  assert.equal(await openMembers(new MembersKeeper(fakeMembers([], true), asTold), kept), null);
  assert.deepEqual(kept.reports, [['offline', { action: 'read the workspace’s members' }]]);
});

void test('members the server tells this person no more are not offered, and it is no failure', async () => {
  const kept = reporter();
  const store: MembersStore = {
    list: () => Promise.reject(new NoAccessError('Only the team is told of the members')),
    save: () => Promise.resolve({ members: [] }),
  };
  assert.equal(await openMembers(new MembersKeeper(store, asTold), kept), null);
  assert.deepEqual(kept.reports, []);
});

void test('a person the server no longer lists after the save is refused, not shown as kept', async () => {
  const store: MembersStore = {
    list: () => Promise.resolve({ members: [makeServerMember()] }),
    save: () => Promise.resolve({ members: [] }),
  };
  const keeper = new MembersKeeper(store, asTold);
  await keeper.read();
  await assert.rejects(
    keeper.save(
      { person: 'dev-1', role: 'finance', state: 'active' },
      { action: 'member.edit', comment: '', summary: '' },
    ),
    { message: 'The server no longer lists dev-1' },
  );
});

void test('the save answers the person as the server kept them, found among the others by their email', async () => {
  const nadia = makeServerMember({ email: 'nadia@acme.example', person: 'pm-1', role: 'owner' });
  const store: MembersStore = {
    list: () => Promise.resolve({ members: [nadia, makeServerMember()] }),
    save: () =>
      Promise.resolve({ members: [nadia, makeServerMember({ role: 'client', access: { projects: ['site'] } })] }),
  };
  const keeper = new MembersKeeper(store, asTold);
  const shownAtFirst = await keeper.read();
  const saved = await keeper.save(
    { person: 'dev-1', role: 'client', access: { projects: 'all' }, state: 'active' },
    { action: 'member.edit', comment: '', summary: '' },
  );
  assert.deepEqual(
    [shownAtFirst[1], saved],
    [
      { person: 'dev-1', role: 'member', access: {}, state: 'active' },
      { person: 'dev-1', role: 'client', access: { projects: ['site'] }, state: 'active' },
    ],
  );
});

void test('a member who sees every project is shown seeing all of them', async () => {
  const store = fakeMembers([makeServerMember({ access: { projects: 'all' } })]);
  assert.deepEqual(await new MembersKeeper(store, asTold).read(), [
    { person: 'dev-1', role: 'member', access: { projects: 'all' }, state: 'active' },
  ]);
});

void test('a member with no place on the team is refused by their email, never matched to another one off the team', async () => {
  const store = fakeMembers([makeServerMember({ email: 'omar@acme.example', person: null, state: 'invited' })]);
  const keeper = new MembersKeeper(store, asTold);
  await keeper.read();
  await assert.rejects(
    keeper.save(
      { person: null, email: 'lina@acme.example', role: 'member', state: 'invited' },
      { action: 'member.edit', comment: '', summary: '' },
    ),
    { message: 'lina@acme.example is not in the workspace’s list' },
  );
  await assert.rejects(
    keeper.save(
      { person: null, role: 'member', state: 'invited' },
      { action: 'member.edit', comment: '', summary: '' },
    ),
    { message: 'A member is not in the workspace’s list' },
  );
  assert.deepEqual(store.saved, []);
});

void test('members read again are taken up only when asked: until then a change goes over the ones before', async () => {
  const store = fakeMembers([makeServerMember()]);
  const keeper = new MembersKeeper(store, asTold);
  await keeper.read();
  store.list = () => Promise.resolve({ members: [makeServerMember({ email: 'omar@acme.example', role: 'client' })] });
  const take = await keeper.again();
  const change = { action: 'member.edit', comment: '', summary: 'Dana' } as const;
  await keeper.save({ person: 'dev-1', role: 'member', state: 'active' }, change);
  const shown = take();
  await assert.rejects(keeper.save({ person: 'dev-1', role: 'member', state: 'active' }, change), /no longer lists/u);
  assert.deepEqual(
    [store.saved.map(([member]) => member.email), shown],
    [['dana@acme.example', 'omar@acme.example'], [{ person: 'dev-1', role: 'client', access: {}, state: 'active' }]],
  );
});
