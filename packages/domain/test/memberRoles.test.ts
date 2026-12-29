// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a member's record is read as roles and exceptions, whichever way it is kept, and what it becomes when roles are
 * given, moved to another or brought back.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isClientMember, rolesKept, spaceTold } from '../src/memberRoles.ts';
import { memberBack, memberGiven, memberMoved } from '../src/membersKept.ts';
import { may } from '../src/rights.ts';
import { apart, makeNamedMember, makeOwner, makeRole, makeRoleMember, makeRoleSpace, on, rowOf } from './roleSpaces.ts';

/** A client's role of the workspace's own. */
const GUEST = makeRole({ id: 'R-guest', client: true });

test('one kept by a role’s name has that role on every project, or on those said by hand', () => {
  const named = [makeNamedMember(), makeNamedMember({ access: { projects: ['site'] } })];
  assert.deepEqual(
    named.map((member) => rolesKept([], member)),
    [
      { roles: [on('member')], except: [] },
      { roles: [on('member', ['site'])], except: [] },
    ],
  );
});

test('an area set by hand is an exception for its kinds and no other, but for the right to give roles', () => {
  const member = makeNamedMember({ access: { areas: { settings: 'edit', load: 'view', timeOff: 'none' } } });
  assert.deepEqual(rolesKept([], member).except, [
    apart('all', {
      ...rowOf('team', ['see']),
      ...rowOf('load', ['see']),
      ...rowOf('timeOff', []),
      ...rowOf('settings', ['see', 'change'], 'all'),
    }),
  ]);
});

test('an area opened by hand reaches as the role does, and gives a new project only beside a role that has it', () => {
  const plan = ['member', 'manager'].map(
    (role) => rolesKept([], makeNamedMember({ role, access: { areas: { chart: 'edit' } } })).except[0]?.can.plan,
  );
  const people = rolesKept([], makeNamedMember({ role: 'office', access: { areas: { people: 'edit' } } })).except[0];
  assert.deepEqual(plan, [
    { do: ['see', 'change', 'decide'], whose: 'projects' },
    { do: ['see', 'create', 'change', 'decide'], whose: 'projects' },
  ]);
  assert.deepEqual(people?.can.people, { do: ['see', 'create', 'change', 'delete'], whose: 'all' });
});

test('a client, and one whose role is gone, are on the projects said and no other, and by hand only closed', () => {
  const access = { areas: { tasks: 'edit', meetings: 'none' } } as const;
  const shut = [apart('all', rowOf('meetings', []))];
  assert.deepEqual(
    ['client', 'R-gone'].map((role) => rolesKept([], makeNamedMember({ role, access }))),
    [
      { roles: [on('client', [])], except: shut },
      { roles: [on('R-gone', [])], except: shut },
    ],
  );
});

test('a name that is a role of the workspace’s own is not read as that role: it is no ready one', () => {
  const member = makeNamedMember({ role: 'R-1', access: { areas: { tasks: 'edit' } } });
  assert.deepEqual(rolesKept([makeRole({ can: rowOf('tasks', ['see']) })], member).except, []);
});

test('one who has roles is read as they are, and the owner kept by name has none', () => {
  const held = { roles: [on('sponsor', ['site'])], except: [apart('all', rowOf('risks', []))] };
  assert.deepEqual(
    [rolesKept([], makeRoleMember(held)), rolesKept([], makeNamedMember({ role: 'owner' }))],
    [held, { roles: [], except: [] }],
  );
});

test('a client is one whose every role the workspace has is a client’s; with none of them, by their word', () => {
  const members = [
    makeRoleMember({ roles: [on('client'), on('R-guest'), on('R-gone')] }),
    makeRoleMember({ role: 'client', roles: [on('client'), on('member')] }),
    makeRoleMember({ role: 'client', roles: [on('R-gone')] }),
    makeRoleMember(),
    makeOwner(),
    makeNamedMember({ role: 'client' }),
  ];
  assert.deepEqual(
    members.map((member) => isClientMember([GUEST], member)),
    [true, false, true, false, false, true],
  );
});

test('the owner is no client, whatever roles their record holds', () => {
  assert.equal(isClientMember([], makeRoleMember({ role: 'owner', roles: [on('client')] })), false);
});

test('roles given take the place of all a member had, the word they are kept by among it', () => {
  const was = makeNamedMember({ role: 'client', access: { projects: ['site'] } });
  const { email, person, state } = was;
  const seat = { email, person, state };
  const words = [[on('client', ['site'])], [on('client'), on('member')], []].map((roles) =>
    memberGiven(makeRoleSpace(), was, { roles, except: [] }),
  );
  assert.deepEqual(words, [
    { ...seat, role: 'client', roles: [on('client', ['site'])], except: [] },
    { ...seat, role: 'member', roles: [on('client'), on('member')], except: [] },
    { ...seat, role: 'client', roles: [], except: [] },
  ]);
});

test('one of the team given only a client’s role is kept as a client', () => {
  const given = memberGiven(makeRoleSpace(), makeNamedMember(), { roles: [on('client', ['site'])], except: [] });
  assert.equal(given.role, 'client');
});

test('one of the team given only a role that is gone is no client for it', () => {
  const given = memberGiven(makeRoleSpace(), makeRoleMember(), { roles: [on('R-gone')], except: [] });
  assert.equal(given.role, 'member');
});

test('an exception goes with the role it stood on', () => {
  const pay = rowOf('payments', ['see']);
  const except = [apart(['site', 'app'], pay), apart(['app'], pay), apart('all', {}), apart('all', pay)];
  const space = makeRoleSpace();
  const given = memberGiven(space, makeRoleMember(), {
    roles: [on('member', ['site']), on('observer', ['crm'])],
    except,
  });
  const bare = memberGiven(space, makeRoleMember(), { roles: [], except });
  assert.deepEqual([given.except, bare.except], [[apart(['site'], pay), apart('all', pay)], []]);
});

test('that a role is gone is said until one is given', () => {
  const lost = makeRoleMember({ roleGone: true });
  const [none, one] = [[], [on('member')]].map((roles) => memberGiven(makeRoleSpace(), lost, { roles, except: [] }));
  assert.deepEqual([none, one], [lost, { ...makeRoleMember(), email: lost.email, roles: [on('member')] }]);
  const bare = makeRoleMember();
  assert.deepEqual(memberGiven(makeRoleSpace(), bare, { roles: [], except: [] }), bare);
});

test('who comes back has the roles there still are; with every one there they are as they were', () => {
  const [some, whole] = [
    makeRoleMember({ state: 'left', roles: [on('R-gone', ['site']), on('observer', ['app'])] }),
    makeRoleMember({ state: 'left', roles: [on('observer', ['app'])] }),
  ];
  assert.deepEqual(memberBack(makeRoleSpace(), some), { ...some, roles: [on('observer', ['app'])] });
  assert.equal(memberBack(makeRoleSpace(), whole), whole);
});

test('who comes back with no role left has none and it is said; a client stays a client', () => {
  const lost = [
    makeRoleMember({ roles: [on('R-gone')], except: [apart('all', rowOf('risks', []))] }),
    makeRoleMember({ role: 'client', roles: [on('R-gone')] }),
  ];
  assert.deepEqual(
    lost.map((member) => memberBack(makeRoleSpace(), member)),
    lost.map((member) => ({ ...member, roles: [], except: [], roleGone: true })),
  );
});

test('the owner comes back as they were, whatever roles their record holds', () => {
  const owner = makeRoleMember({ role: 'owner', roles: [on('R-gone')] });
  assert.equal(memberBack(makeRoleSpace(), owner), owner);
});

test('coming back keeps an exception that closes something, and leaves one that would only give', () => {
  const wide = makeRole({ can: { ...rowOf('payments', ['see'], 'all'), ...rowOf('risks', ['see']) } });
  const space = makeRoleSpace({ roles: [wide] });
  const except = [
    apart(['site', 'app'], { ...rowOf('payments', []), ...rowOf('costs', ['see']) }),
    apart(['site', 'app'], rowOf('costs', ['see'])),
    apart(['site'], rowOf('knowledge', ['see'])),
    apart('all', rowOf('log', ['see'])),
  ];
  const back = memberBack(space, makeRoleMember({ roles: [on('R-gone', ['site']), on('R-1', ['app'])], except }));
  assert.deepEqual(rolesKept(space.roles, back).except, [
    apart(['site', 'app'], { ...rowOf('payments', []), ...rowOf('costs', ['see']) }),
    apart(['app'], rowOf('costs', ['see'])),
    apart('all', rowOf('log', ['see'])),
  ]);
  assert.equal(may(space, back, { kind: 'payments', act: 'see', project: 'site' }), false);
});

test('coming back leaves an exception that another closes the same by, and one that takes nothing', () => {
  const space = makeRoleSpace({ roles: [makeRole({ can: rowOf('payments', ['see'], 'all') })] });
  const [closed, open] = [rowOf('payments', []), rowOf('payments', ['see'], 'all')];
  const roles = [on('R-gone', ['site']), on('R-1', ['app'])];
  const kept = [[apart(['site'], closed), apart('all', closed)], [apart(['site'], open)]].map(
    (except) => rolesKept(space.roles, memberBack(space, makeRoleMember({ roles, except }))).except,
  );
  assert.deepEqual(kept, [[apart('all', closed)], []]);
});

test('one’s own record tells the projects their roles are given on, and nobody of the workspace', () => {
  const roles = [makeRole()];
  assert.deepEqual(spaceTold(roles, makeRoleMember({ roles: [on('R-1', ['site', 'app']), on('member')] })), {
    ...{ roles, people: [] },
    projects: [
      { id: 'site', people: [] },
      { id: 'app', people: [] },
    ],
  });
});

test('a removed role gives its people another, held once, on the projects of the two', () => {
  const space = makeRoleSpace({ roles: [makeRole()] });
  const held = [
    [on('R-1', ['site']), on('member', ['app', 'site'])],
    [on('R-1', ['site']), on('member')],
    [on('member', ['app']), on('R-1')],
    [on('observer'), on('R-1', ['app'])],
    [on('R-1'), on('member', ['app'])],
    [on('observer'), on('member', ['app']), on('R-1', ['site'])],
  ];
  assert.deepEqual(
    held.map(
      (roles) => rolesKept([], memberMoved(space, makeRoleMember({ roles }), { from: 'R-1', to: 'member' })).roles,
    ),
    [
      [on('member', ['site', 'app'])],
      [on('member')],
      [on('member')],
      [on('observer'), on('member', ['app'])],
      [on('member')],
      [on('observer'), on('member', ['app', 'site'])],
    ],
  );
});

test('a role removed with none in its place is nobody’s, and who did not have it stays as they were', () => {
  const [had, other] = [makeRoleMember({ roles: [on('R-1'), on('member', ['app'])] }), makeNamedMember()];
  assert.deepEqual(memberMoved(makeRoleSpace(), had, { from: 'R-1', to: null }), {
    ...had,
    roles: [on('member', ['app'])],
  });
  assert.equal(memberMoved(makeRoleSpace(), other, { from: 'R-1', to: null }), other);
});

test('a client who gets a team’s role leaves behind what was opened to them; one who stays a client keeps it', () => {
  const space = makeRoleSpace({ roles: [GUEST] });
  const except = [apart('all', rowOf('reports', []))];
  const was = makeRoleMember({ role: 'client', roles: [on('R-guest')], except });
  assert.deepEqual(
    ['member', 'client', null].map((to) => memberMoved(space, was, { from: 'R-guest', to })),
    [
      { ...was, role: 'member', roles: [on('member')], except: [] },
      { ...was, roles: [on('client')] },
      { ...was, roles: [] },
    ],
  );
});

test('one of the team keeps their exceptions when a role of theirs is moved', () => {
  const was = makeRoleMember({ roles: [on('member')], except: [apart('all', rowOf('risks', []))] });
  assert.deepEqual(memberMoved(makeRoleSpace(), was, { from: 'member', to: 'observer' }), {
    ...was,
    roles: [on('observer')],
  });
});
