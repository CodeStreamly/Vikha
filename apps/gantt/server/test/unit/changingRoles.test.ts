// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Making, changing, bringing back and removing a role, judged on the roles and the seats kept at that moment. */
import assert from 'node:assert/strict';
import { readyRole, type Role } from '@vikha/domain';
import { test } from 'vitest';
import type { RoleAsked } from '../../src/domain/changingRoles.ts';
import { NotAllowedError } from '../../src/domain/members.ts';
import {
  RoleBeyondError,
  RoleChangedError,
  RolePeopleLeftError,
  RoleRefusedError,
} from '../../src/domain/roleRefusals.ts';
import { roleTold } from '../../src/domain/rolesTold.ts';
import type { Judging } from '../../src/domain/seatChanges.ts';
import {
  changedBy,
  makeAdded,
  makeBack,
  makeChangedReady,
  makeEdited,
  makeJudging,
  makeOwnRole,
  makeRemoved,
  makeSeat,
  SEEN,
} from '../changingRoles.ts';
import { makeEmail, makeMember } from '../factories.ts';

/** Every act of the roles, and seeing the plan where the role is given. */
const HANDS = { roles: { do: ['see', 'create', 'change', 'delete'], whose: 'all' }, plan: SEEN } as const;

/** The role of one who may do anything with the roles, and sees the plan. */
const KEEPER: Role = { id: 'R-keeper', from: 'member', name: 'Keeper', can: HANDS };

/** Omar, who keeps the roles. */
const omar = makeSeat('omar', { role: KEEPER.id, access: { projects: 'all' } });

/** Why the change is refused: the field, the kind and how many people it leaves with none; what is lacked; what is there now. */
function refusalOf(judging: Judging, asked: RoleAsked, name = 'nadia'): unknown {
  try {
    changedBy(name, judging, { asked });
    return 'kept';
  } catch (error: unknown) {
    if (error instanceof RoleRefusedError) return [error.field, error.kind];
    if (error instanceof RolePeopleLeftError) return [error.field, error.kind, error.people];
    if (error instanceof RoleBeyondError) return error.of;
    if (error instanceof RoleChangedError) return ['changed', error.now];
    throw error;
  }
}

test('AC3: a role is made as a copy of one there is, with a name and ticks of its own and an id of the server’s', () => {
  const { role, isKept, was, moved } = changedBy('nadia', makeJudging([]), {
    asked: makeAdded({ name: '  Analyst ' }),
  });
  assert.deepEqual(
    [role, isKept, was, moved],
    [{ id: 'R-7', from: 'member', name: 'Analyst', can: { plan: SEEN } }, true, null, []],
  );
});

test('AC3: a copy of a client’s role is a client’s, and keeps nothing that is not opened to clients', () => {
  const can = { reports: SEEN, contracts: SEEN };
  const { role } = changedBy('nadia', makeJudging([]), { asked: makeAdded({ from: 'client', can }) });
  assert.deepEqual([role.client, Object.keys(role.can)], [true, ['reports']]);
});

test('an id that a role has, or that the record of one who left names, is not given to another role', () => {
  const left = makeSeat('lee', { role: 'R-2', state: 'left' });
  const { role } = changedBy('nadia', makeJudging([makeOwnRole()], [left]), {
    asked: makeAdded({ name: 'Second' }),
    ids: ['R-1', 'R-2', 'R-3'],
  });
  assert.equal(role.id, 'R-3');
});

test('AC3: a role is not made without a name, with a long one or another role’s, nor from a role that is gone', () => {
  const judging = makeJudging([makeOwnRole()]);
  const named = ['  ', 'x'.repeat(41), 'x'.repeat(40), 'ANALYST'].map((name) =>
    refusalOf(judging, makeAdded({ name })),
  );
  const from = ['R-9', null].map((source) => refusalOf(judging, makeAdded({ name: 'Other', from: source })));
  assert.deepEqual(
    [named, from],
    [
      [['name', 'empty'], ['name', 'long'], 'kept', ['name', 'name-taken']],
      [
        ['from', 'gone'],
        ['from', 'gone'],
      ],
    ],
  );
});

test('a role that reaches the people of one’s teams is refused, by its ticks and by the role it is copied from', () => {
  const judging = makeJudging([makeOwnRole()]);
  const can = { load: { do: ['see'], whose: 'people' } } as const;
  assert.deepEqual(
    [
      refusalOf(judging, makeAdded({ name: 'Lead', can })),
      refusalOf(judging, makeAdded({ name: 'Lead', from: 'resources' })),
      refusalOf(judging, makeEdited(makeOwnRole(), { can })),
      refusalOf(judging, makeEdited(readyRole('resources'), { can: {} })),
      refusalOf(judging, makeRemoved(makeOwnRole(), 'resources')),
    ],
    [
      ['can', 'teams'],
      ['can', 'teams'],
      ['can', 'teams'],
      ['can', 'teams'],
      ['can', 'teams'],
    ],
  );
});

test('AC3: a role of the workspace’s own changes its ticks and its name, its own in another case too', () => {
  const [own, can] = [makeOwnRole(), { plan: SEEN, costs: SEEN }];
  const changed = changedBy('nadia', makeJudging([own]), { asked: makeEdited(own, { name: 'ANALYST', can }) });
  assert.deepEqual([changed.role, changed.isKept, changed.was], [{ ...own, name: 'ANALYST', can }, true, own]);
});

test('a ready role changes its ticks and keeps no name, whatever is sent', () => {
  const { role } = changedBy('nadia', makeJudging([]), {
    asked: makeEdited({ ...readyRole('member'), name: 'Member' }, { name: 'Crew', can: { plan: SEEN } }),
  });
  assert.deepEqual([role.id, role.name, role.can], ['member', null, { plan: SEEN }]);
});

test('AC4: a ready role brought back is as it comes, and is kept no more; one of the workspace’s own is not', () => {
  const [changed, own] = [makeChangedReady({ costs: SEEN }), makeOwnRole()];
  const judging = makeJudging([changed, own]);
  const { role, isKept, was } = changedBy('nadia', judging, { asked: makeBack(changed) });
  assert.deepEqual([role, isKept, was?.can.costs], [readyRole('member'), false, SEEN]);
  assert.deepEqual(refusalOf(judging, makeBack(own)), ['id', 'own']);
});

test('AC5: everybody who had a removed role gets the other on the same projects, one who left too', () => {
  const access = { projects: ['site'], areas: { log: 'none' } } as const;
  const seats = [
    makeSeat('omar', { role: 'R-1', access }),
    makeSeat('lee', { role: 'R-1', state: 'left', access: { projects: 'all' } }),
    makeSeat('dana'),
  ];
  const { role, isKept, moved } = changedBy('nadia', makeJudging([makeOwnRole()], seats), {
    asked: makeRemoved(makeOwnRole(), 'finance'),
  });
  assert.deepEqual(
    [role.id, isKept, moved.map(({ email, role: now, state }) => [email, now, state])],
    [
      'R-1',
      false,
      [
        [seats[0]?.email, 'finance', 'active'],
        [seats[1]?.email, 'finance', 'left'],
      ],
    ],
  );
  assert.deepEqual(
    moved.map((seat) => [seat.access.projects, seat.access.areas, seat.access.except?.length]),
    [
      [['site'], undefined, 1],
      ['all', undefined, undefined],
    ],
  );
});

test('AC5: one of the team who had a removed role is kept on the place their address has there', () => {
  const judging = makeJudging([makeOwnRole()], [makeSeat('omar', { role: 'R-1' })]);
  const team = { ...judging.roster.team, members: [makeMember({ id: 'dev-2', email: makeEmail('omar') })] };
  const { moved } = changedBy(
    'nadia',
    { ...judging, roster: { ...judging.roster, team } },
    { asked: makeRemoved(makeOwnRole(), 'finance') },
  );
  assert.deepEqual(
    moved.map(({ person }) => person),
    ['dev-2'],
  );
});

test('AC5: a role is not removed while people who are in or invited have it and nobody said which they get', () => {
  const seats = [makeSeat('omar', { role: 'R-1', state: 'invited' }), makeSeat('lee', { role: 'R-1', state: 'left' })];
  const removed = makeRemoved(makeOwnRole());
  assert.deepEqual(
    [seats, seats.slice(1), []].map((kept) => refusalOf(makeJudging([makeOwnRole()], kept), removed)),
    [['to', 'empty', 1], 'kept', 'kept'],
  );
});

test('a role that only people who left have is removed with none in its place, and their record stays as it is', () => {
  const judging = makeJudging([makeOwnRole()], [makeSeat('lee', { role: 'R-1', state: 'left' }), makeSeat('omar')]);
  const { isKept, moved } = changedBy('nadia', judging, { asked: makeRemoved(makeOwnRole()) });
  assert.deepEqual([isKept, moved], [false, []]);
});

test('AC5: a removed role gives way only to another there is, a client’s to a client’s', () => {
  const guest = makeOwnRole({ id: 'R-2', from: 'client', name: 'Guest', client: true });
  const judging = makeJudging([makeOwnRole(), guest]);
  const why = (role: Role, to: string): unknown => refusalOf(judging, makeRemoved(role, to));
  assert.deepEqual(
    [
      why(makeOwnRole(), 'R-9'),
      why(makeOwnRole(), 'R-1'),
      why(makeOwnRole(), 'client'),
      why(guest, 'member'),
      why(guest, 'client'),
      why(readyRole('member'), 'finance'),
    ],
    [['to', 'gone'], ['to', 'gone'], ['to', 'mark'], ['to', 'mark'], 'kept', ['id', 'ready']],
  );
});

test('a role changed since it was opened is refused with the one there now, and one that is gone with none', () => {
  const now = makeOwnRole({ can: { plan: SEEN, costs: SEEN } });
  const judging = makeJudging([now]);
  const renamed = makeEdited(now, { seen: { ...now, name: 'Guest' } });
  const changed = ['changed', now];
  assert.deepEqual(
    [
      refusalOf(judging, makeEdited(makeOwnRole())),
      refusalOf(judging, renamed),
      refusalOf(judging, makeRemoved(makeOwnRole())),
      refusalOf(judging, makeEdited(makeOwnRole({ id: 'R-9' }))),
      refusalOf(judging, makeBack(makeChangedReady({ costs: SEEN }))),
    ],
    [changed, changed, changed, ['changed', null], ['changed', roleTold(readyRole('member'))]],
  );
});

test('AC7: one who may not make, change or remove a role is refused with that act', () => {
  const [own, dana] = [makeOwnRole(), makeSeat('dana')];
  const judging = makeJudging([own], [dana]);
  const asked = [makeAdded({ name: 'Other' }), makeEdited(own), makeBack(readyRole('finance')), makeRemoved(own)];
  assert.deepEqual(
    asked.map((one) => refusalOf(judging, one, 'dana')),
    ['create', 'change', 'change', 'delete'].map((act) => ({ kind: 'roles', act })),
  );
});

test('AC7: nobody but the owner changes or removes the role they have', () => {
  const judging = makeJudging([KEEPER], [omar]);
  const asked = [makeEdited(KEEPER, { can: { plan: SEEN } }), makeRemoved(KEEPER, 'member')];
  assert.deepEqual(
    [asked.map((one) => refusalOf(judging, one, 'omar')), asked.map((one) => refusalOf(judging, one))],
    [
      [
        { kind: 'roles', act: 'change' },
        { kind: 'roles', act: 'change' },
      ],
      ['kept', 'kept'],
    ],
  );
});

test('AC7: what a role gives, and what it takes away, is what its maker has', () => {
  const own = makeOwnRole();
  const paid = makeOwnRole({ id: 'R-2', name: 'Paid', can: { plan: SEEN, costs: SEEN } });
  const judging = makeJudging(
    [KEEPER, own, paid],
    [omar, makeSeat('lee', { role: 'R-2', access: { projects: 'all' } })],
  );
  const costs = { kind: 'costs', act: 'see' };
  assert.deepEqual(
    [
      refusalOf(judging, makeAdded({ name: 'Other' }), 'omar'),
      refusalOf(judging, makeAdded({ name: 'Other', can: { costs: SEEN } }), 'omar'),
      refusalOf(judging, makeEdited(own, { can: { plan: SEEN, costs: SEEN } }), 'omar'),
      refusalOf(judging, makeEdited(paid, { can: { plan: SEEN } }), 'omar'),
      refusalOf(judging, makeRemoved(paid, 'R-1'), 'omar'),
    ],
    ['kept', costs, costs, costs, costs],
  );
});

test('AC7: a ready role is brought back only by one who has what that gives again', () => {
  const changed = { ...readyRole('member'), can: { plan: SEEN } };
  const judging = makeJudging([KEEPER, changed], [omar]);
  assert.deepEqual(
    [refusalOf(judging, makeBack(changed), 'omar'), refusalOf(judging, makeBack(changed))],
    [{ kind: 'charters', act: 'see' }, 'kept'],
  );
});

test('one who is not in the workspace now changes no role', () => {
  const judging = makeJudging([KEEPER], [{ ...omar, state: 'left' }]);
  const byName = (name: string) => (): unknown => changedBy(name, judging, { asked: makeAdded() });
  assert.throws(byName('omar'), new NotAllowedError('You are not in this workspace'));
  assert.throws(byName('zoe'), NotAllowedError);
});
