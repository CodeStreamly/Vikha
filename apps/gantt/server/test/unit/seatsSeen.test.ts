// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which people of the workspace, and what of their access, one is told by the kinds of data open to them. */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberAccess, type MemberState, type RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { isSeatTold, membersSeen } from '../../src/domain/seatsSeen.ts';
import { Rights, type PlanGround } from '../../src/domain/rights.ts';
import { makeEmail } from '../factories.ts';
import { rightsByEach, spaceWith } from '../rights.ts';
import type { AccessRole } from '../setAreas.ts';

/** Dana and Omar on the site's team, Kim on the app's. */
const GROUND: PlanGround = {
  people: [{ id: 'dana' }, { id: 'omar' }, { id: 'kim' }],
  projects: [
    { id: 'site', team: ['dana', 'omar'] },
    { id: 'app', team: ['kim'] },
  ],
};

/** To see and no more. */
const SEE = { do: ['see'], whose: 'projects' } as const;

/** Somebody of the workspace, their address their id's. */
function makeSeat(person: string, over: { role?: AccessRole; access?: MemberAccess; state?: MemberState } = {}) {
  return workspaceMember({ email: makeEmail(person), person, role: 'member', ...over });
}

/** What Kim, with each of these rows on its projects, is told of the members: who, and on which projects. */
function toldTo(rows: Parameters<typeof rightsByEach>[0], ...members: ReturnType<typeof makeSeat>[]): unknown[] {
  return membersSeen(members, { roles: [], rights: rightsByEach(rows, GROUND, 'kim') }).map(({ person, access }) => [
    person,
    access,
  ]);
}

test('one who sees the roles, or the settings, is told of everybody, whole, those who left too', () => {
  const members = [makeSeat('dana', { access: { areas: { money: 'none' } } }), makeSeat('omar', { state: 'left' })];
  const whole = members.map(({ person, access }) => [person, access]);
  const by = (can: RoleRows): unknown[] => toldTo([[can, 'all']], ...members);
  const all = { do: ['see'], whose: 'all' } as const;
  assert.deepEqual([by({ roles: all }), by({ settings: all }), by({ plan: SEE })], [whole, whole, []]);
});

test('of another whose card is open one is told the projects whose team is open, and nothing set by hand', () => {
  const dana = makeSeat('dana', { access: { projects: ['app', 'site'], areas: { money: 'none' } } });
  const told = (at: readonly string[]): unknown[] =>
    toldTo(
      [
        [{ people: SEE }, ['site']],
        [{ team: SEE }, at],
      ],
      dana,
    );
  assert.deepEqual(
    [told(['site']), told(['site', 'app']), told([])],
    [[['dana', { projects: ['site'] }]], [['dana', { projects: ['app', 'site'] }]], []],
  );
});

test('of another on every project one is told just that, and of one who left, or is on none, nothing', () => {
  const rows = [[{ people: SEE, team: SEE }, ['site']]] as const;
  const [every, left, none] = [
    makeSeat('dana'),
    makeSeat('dana', { state: 'left' }),
    makeSeat('dana', { access: { projects: ['app'] } }),
  ];
  assert.deepEqual(
    [every, left, none].map((member) => toldTo(rows, member)),
    [[['dana', {}]], [], []],
  );
});

test('a card open on one project says nothing of who works on another', () => {
  const rows = [
    [{ people: SEE }, ['site']],
    [{ team: SEE }, 'all'],
  ] as const;
  const rights = rightsByEach(rows, GROUND);
  const seats = ['omar', 'kim'].map((person) => ({ email: makeEmail(person), person }));
  assert.deepEqual(
    seats.map((seat) => isSeatTold(rights, seat)),
    [true, false],
  );
});

test('the owner is told of to whoever sees their card, whichever teams are open', () => {
  const rows = [[{ people: SEE }, ['site']]] as const;
  assert.deepEqual(toldTo(rows, makeSeat('dana', { role: 'owner' })), [['dana', {}]]);
});

test('one’s own seat is told whole, by one’s place on the team or by one’s address', () => {
  const access = { projects: ['app'], areas: { money: 'none' } } as const;
  const byAddress = workspaceMember({ email: makeEmail('Kim'), person: null, role: 'client' });
  const rights = new Rights(spaceWith([]), byAddress);
  assert.deepEqual(toldTo([], makeSeat('kim', { access }), makeSeat('dana')), [['kim', access]]);
  assert.deepEqual(
    [
      { email: makeEmail('kim').toUpperCase(), person: null },
      { email: makeEmail('omar'), person: null },
      { email: '', person: null },
    ].map((seat) => isSeatTold(rights, seat)),
    [true, false, false],
  );
});
