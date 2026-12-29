// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change of somebody's access, or an invitation, makes of their seat: whether they are in is the server's to say,
 * an address nobody kept is invited, and a seat closed to the asker is told of in one way whatever its state.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberState, type Role, type RoleRows, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { invitedMember, type Invitee } from '../../src/domain/invitation.ts';
import type { Roster } from '../../src/domain/members.ts';
import { changeMember } from '../../src/domain/seatChanges.ts';
import { makeEmail, makeMember } from '../factories.ts';
import { makeInvitee } from '../inviting.ts';
import { GIVING, judged } from '../rights.ts';

/** The states a seat has. */
const STATES = ['invited', 'active', 'left'] as const satisfies readonly MemberState[];

/** Omar, off the team, a member of every project in this state. */
function makeOmar(state: MemberState, over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return { ...workspaceMember({ email: makeEmail('omar'), person: null, role: 'member', state }), ...over };
}

/** Nadia's workspace, Dana its manager, with these kept beside her. */
function makeRoster(...kept: WorkspaceMember[]): Roster {
  const members = [makeMember({ id: 'dana', email: makeEmail() })];
  const dana = workspaceMember({ email: makeEmail(), person: 'dana', role: 'manager' });
  return { owner: makeEmail('nadia'), team: { timezone: 'Europe/Kyiv', members }, kept: [dana, ...kept] };
}

/** What this answers, or the name and the words of its refusal. */
function toldBy<T>(asked: () => T): T | string {
  try {
    return asked();
  } catch (error: unknown) {
    return String(error);
  }
}

/** The state Omar's seat has once Dana sends it as this one; whether he had come in is told. */
function sentAs(state: MemberState, was: WorkspaceMember, hasComeIn: boolean): string {
  const judging = { ...judged(makeRoster(was)), hasComeIn };
  return toldBy(() => changeMember(judging, makeEmail(), { ...was, state }).state);
}

test('a save takes a seat away and gives it back; it lets nobody in, nor puts one who is in out of the door', () => {
  const made = (hasComeIn: boolean): string[][] =>
    STATES.map((was) => STATES.map((sent) => sentAs(sent, makeOmar(was), hasComeIn)));
  assert.deepEqual(
    [made(true), made(false)],
    [
      [
        ['invited', 'invited', 'left'],
        ['active', 'active', 'left'],
        ['invited', 'active', 'left'],
      ],
      [
        ['invited', 'invited', 'left'],
        ['active', 'active', 'left'],
        ['invited', 'invited', 'left'],
      ],
    ],
  );
});

test('one of the team with no row of their own is in, and is taken out as anybody is', () => {
  const roster = makeRoster();
  const members = [...roster.team.members, makeMember({ id: 'omar', email: makeEmail('omar') })];
  const judging = judged({ ...roster, team: { ...roster.team, members } });
  const kept = STATES.map((state) => changeMember(judging, makeEmail(), makeOmar(state)).state);
  assert.deepEqual(kept, ['active', 'active', 'left']);
});

/** The role of the managers with these rows in place of theirs. */
function makeRole(can: RoleRows): Role {
  return { ...GIVING, can: { ...GIVING.can, ...can } };
}

test('an address nobody kept is invited, by one who may bring people in', () => {
  const change = (role: Role, state: MemberState): string =>
    toldBy(() => changeMember(judged(makeRoster(), [], [role]), makeEmail(), makeOmar(state)).state);
  const closed = makeRole({ people: { do: ['see', 'change'], whose: 'projects' } });
  assert.deepEqual(
    [STATES.map((state) => change(GIVING, state)), change(closed, 'active')],
    [['invited', 'invited', 'invited'], 'NotAllowedError: Only someone who may invite people brings a new one in'],
  );
});

test('an address nobody kept is given no more than its asker holds', () => {
  const omar = makeOmar('active', { access: { areas: { settings: 'edit' } } });
  assert.equal(
    toldBy(() => changeMember(judged(makeRoster()), makeEmail(), omar)),
    'NotAllowedError: Nobody grants more than they hold themselves: settings, see',
  );
});

/** What Dana, whose role is this, is told when she invites Omar, kept so. */
function invites(role: Role, was: WorkspaceMember | null, given: Invitee['given']): unknown {
  const judging = judged(makeRoster(...(was === null ? [] : [was])), ['site'], [role]);
  return toldBy(() => invitedMember(judging, makeEmail(), makeInvitee({ given })).state);
}

test('an invitation sent again gives the access again, so it is judged as one given', () => {
  const [member, settled] = [makeOmar('invited'), makeOmar('invited', { access: { areas: { settings: 'edit' } } })];
  const giving = makeRole({ roles: { do: ['see'], whose: 'all' } });
  assert.deepEqual(
    [invites(GIVING, member, null), invites(giving, member, null), invites(giving, member, member)],
    [
      'invited',
      'NotAllowedError: Only someone who may edit the team changes a person’s access',
      'NotAllowedError: Only someone who may edit the team changes a person’s access',
    ],
  );
  const beyond = 'NotAllowedError: Nobody grants more than they hold themselves: settings, see';
  assert.deepEqual([invites(GIVING, settled, null), invites(GIVING, null, settled)], [beyond, beyond]);
});

test('an invitation is sent again by the owner, and by one who holds all it gives', () => {
  const settled = makeOmar('invited', { access: { areas: { settings: 'edit' } } });
  const whole = makeRole({ ...GIVING.can, settings: { do: ['see', 'change'], whose: 'all' } });
  const judging = judged(makeRoster(settled), ['site'], [GIVING]);
  const byOwner = invitedMember(judging, makeEmail('nadia'), makeInvitee({ given: null }));
  assert.deepEqual([invites(whole, settled, null), byOwner.state], ['invited', 'invited']);
});

test('one who adds nobody but themselves brings no address in, by a change or by an invitation', () => {
  const own = makeRole({ ...GIVING.can, people: { do: ['see', 'create'], whose: 'own' } });
  const change = toldBy(() => changeMember(judged(makeRoster(), [], [own]), makeEmail(), makeOmar('active')).state);
  assert.deepEqual(
    [change, invites(own, null, makeOmar('invited'))],
    [
      'NotAllowedError: Only someone who may invite people brings a new one in',
      'NotAllowedError: Only someone who may edit the team changes a person’s access',
    ],
  );
});

/** A role whose people are those of its projects, and which gives roles without being shown who has which. */
const HIDING = makeRole({
  people: { do: ['see', 'create'], whose: 'projects' },
  roles: { do: ['change'], whose: 'all' },
  settings: { do: [], whose: 'all' },
});

/** What Dana, on the project `site` alone, is told when she invites Omar, kept in this state on `pier`. */
function hiddenInvited(state: MemberState | null, given: Invitee['given']): string {
  const was = state === null ? [] : [makeOmar(state, { access: { projects: ['pier'] } })];
  const { kept, ...roster } = makeRoster(...was);
  const access = { projects: ['site'] };
  const all = kept.map((one) => (one.email === makeEmail() ? { ...one, access } : one));
  const judging = judged({ ...roster, kept: all }, ['site', 'pier'], [HIDING]);
  return toldBy(() => invitedMember(judging, makeEmail(), makeInvitee({ given })).state);
}

test('a seat closed to the asker is answered in one way whatever its state, sent again like an address nobody invited', () => {
  const [given, more] = [
    { role: 'manager', access: { projects: ['site'] } },
    { role: 'manager', access: { projects: ['pier'] } },
  ] as const;
  const told = [null, given, more].map((access) => [...STATES, null].map((state) => hiddenInvited(state, access)));
  const [nobody, closed] = [
    'RefusedError: Nobody at this address was invited yet; invite them with a role',
    'NotAllowedError: The access of the person at this address is not yours to give',
  ];
  const beyond = 'NotAllowedError: Nobody grants more than they hold themselves: the project pier';
  assert.deepEqual(told, [
    [nobody, nobody, nobody, nobody],
    [closed, closed, closed, 'invited'],
    [beyond, beyond, beyond, beyond],
  ]);
});

/** What Omar's seat is kept as once the owner sends it in this state, his role gone from the workspace. */
function goneBack(was: WorkspaceMember, state: MemberState): WorkspaceMember {
  const judging = { ...judged(makeRoster(was)), hasComeIn: true };
  return changeMember(judging, makeEmail('nadia'), { ...was, state });
}

test('one whose role is gone comes back with nothing that was set by hand, till a role is given', () => {
  const access = { projects: ['site'], areas: { money: 'view' } } as const;
  const left = makeOmar('left', { role: 'R-9', access });
  const back = goneBack(left, 'active');
  assert.deepEqual([back.role, back.access, back.state], ['R-9', {}, 'active']);
  assert.deepEqual(goneBack(makeOmar('left', { access }), 'active').access, access);
  const kept = [goneBack(left, 'left'), goneBack({ ...left, state: 'active' }, 'active')];
  assert.deepEqual(
    kept.map((seat) => seat.access),
    [access, access],
  );
});

test('an exception is kept as it was and is given to nobody by a save, nor is the role over a team’s people', () => {
  const except = [{ projects: ['site'], can: { costs: { do: ['see'], whose: 'projects' } } }] as const;
  const was = makeOmar('active', { access: { projects: ['site'], except } });
  const sent = (member: Partial<WorkspaceMember>): string | WorkspaceMember =>
    toldBy(() => changeMember(judged(makeRoster(was)), makeEmail('nadia'), { ...was, ...member }));
  const wider = [except[0], { ...except[0], projects: 'all' as const }];
  assert.deepEqual(
    [sent({}), sent({ access: { projects: ['site'], except: wider } }), sent({ role: 'resources' })],
    [
      was,
      'NotAllowedError: Vikha does not keep an exception by the kind of data yet',
      'NotAllowedError: This workspace keeps no teams yet, so nobody is given the role over the people of one',
    ],
  );
});

test('one who has the role over a team’s people already keeps it, and it is given to nobody by an invitation', () => {
  const resources = makeOmar('active', { role: 'resources' });
  const { role, state } = changeMember(judged(makeRoster(resources)), makeEmail('nadia'), {
    ...resources,
    state: 'left',
  });
  assert.deepEqual([role, state], ['resources', 'left']);
  const invited = (given: Invitee['given']): unknown =>
    toldBy(() => invitedMember(judged(makeRoster()), makeEmail('nadia'), makeInvitee({ given })).role);
  assert.deepEqual(
    [invited({ role: 'resources', access: {} }), invited({ role: 'finance', access: {} })],
    [
      'NotAllowedError: This workspace keeps no teams yet, so nobody is given the role over the people of one',
      'finance',
    ],
  );
});

test('a role the workspace does not have is given to nobody, nor sent again to one who had it', () => {
  const left = makeOmar('left', { role: 'R-9', access: { projects: ['site'] } });
  const byOwner = judged(makeRoster(left), ['site']);
  const refused = 'NotAllowedError: This workspace has no role to give called';
  assert.deepEqual(
    [
      toldBy(() => changeMember(byOwner, makeEmail('nadia'), makeOmar('active', { role: 'R-8' }))),
      toldBy(() => invitedMember(byOwner, makeEmail('nadia'), makeInvitee({ given: null }))),
    ],
    [`${refused} R-8`, `${refused} R-9`],
  );
});

test('one on some projects gives nobody a role on every one, and is told that it is every one', () => {
  const { kept, ...roster } = makeRoster();
  const onSite = kept.map((one) => ({ ...one, access: { projects: ['site'] } }));
  const omar = makeOmar('active', { role: 'manager', access: { projects: 'all' } });
  assert.equal(
    toldBy(() => changeMember(judged({ ...roster, kept: onSite }, ['site']), makeEmail(), omar)),
    'NotAllowedError: Nobody grants more than they hold themselves: every project',
  );
});

test('one who gives roles and invites nobody changes the role of somebody who is here', () => {
  const giving = makeRole({ ...GIVING.can, people: { do: ['see', 'change'], whose: 'projects' } });
  const omar = makeOmar('active');
  const judging = judged(makeRoster(omar), [], [giving]);
  assert.equal(changeMember(judging, makeEmail(), { ...omar, role: 'manager' }).role, 'manager');
});
