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
  assert.equal(invites(GIVING, settled, null), 'invited');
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
