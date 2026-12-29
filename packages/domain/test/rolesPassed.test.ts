// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Nobody gives or takes away what they do not have by a change of somebody's access, nor by a role's removal. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { readyRole, type RoleRows } from '../src/roles.ts';
import { alters, passes, removes } from '../src/rolesPassed.ts';
import { apart, makeNamedMember, makeOwner, makeRole, makeRoleMember, makeRoleSpace, on, rowOf } from './roleSpaces.ts';

/** What a giver has: a member's own rights, and the roles. */
const GIVES: RoleRows = { ...readyRole('member').can, ...rowOf('roles', ['see', 'create', 'change', 'delete'], 'all') };

/** The same with the payments seen. */
const PAID: RoleRows = { ...GIVES, ...rowOf('payments', ['see']) };

/** Roles that see the payments and the risks, and one that reaches the risks of every project. */
const PAY = makeRole({ id: 'R-pay', can: rowOf('payments', ['see']) });
const RISKS = makeRole({ id: 'R-risks', can: rowOf('risks', ['see']) });
const WIDE = makeRole({ id: 'R-wide', can: rowOf('risks', ['see'], 'all') });

/** What one lacks who does not see the payments, the contracts or the risks. */
const LACKS_PAY = [{ kind: 'payments', act: 'see' }];
const LACKS_CONTRACTS = [{ kind: 'contracts', act: 'see' }];
const LACKS_RISKS = [{ kind: 'risks', act: 'see' }];

/** The workspace where Nadia's role opens this. */
function givingSpace(can: RoleRows = GIVES): ReturnType<typeof makeRoleSpace> {
  return makeRoleSpace({ roles: [makeRole({ id: 'R-giver', can }), PAY, RISKS, WIDE] });
}

/** Nadia, with her role on these projects. */
function makeGiver(...projects: readonly string[]): ReturnType<typeof makeRoleMember> {
  return makeRoleMember({ person: 'nadia', roles: [on('R-giver', projects.length > 0 ? projects : 'all')] });
}

test('a role is given and taken away only by one who has all it opens there', () => {
  const [none, paid] = [makeRoleMember(), makeRoleMember({ roles: [on('R-pay', ['site'])] })];
  const found = [
    passes(givingSpace(), makeGiver(), { was: none, now: paid }),
    passes(givingSpace(), makeGiver(), { was: paid, now: none }),
    passes(givingSpace(PAID), makeGiver('site'), { was: none, now: paid }),
    passes(givingSpace(), makeOwner(), { was: none, now: paid }),
    passes(givingSpace(), makeGiver(), { was: paid, now: paid }),
  ];
  assert.deepEqual(found, [LACKS_PAY, LACKS_PAY, [], [], []]);
});

test('coming and leaving are judged as all that a person has, one way as the other', () => {
  const there = makeRoleMember({ roles: [on('R-pay', ['site'])] });
  const left = makeRoleMember({ ...there, state: 'left' });
  const found = [
    { was: null, now: there },
    { was: there, now: null },
    { was: there, now: left },
    { was: left, now: there },
    { was: left, now: left },
    { was: null, now: null },
  ].map((change) => passes(givingSpace(), makeGiver(), change));
  assert.deepEqual(found, [LACKS_PAY, LACKS_PAY, LACKS_PAY, LACKS_PAY, [], []]);
});

test('a record changed in the save its person leaves by is asked about too', () => {
  const was = makeRoleMember({ roles: [on('R-risks', ['site'])] });
  const now = makeRoleMember({ state: 'left', roles: [on('R-pay', ['site'])] });
  assert.deepEqual(passes(givingSpace(), makeGiver(), { was, now }), LACKS_PAY);
});

test('a project is given to be seen only by one who sees it, each that the record names and those to come', () => {
  const space = makeRoleSpace({ roles: [makeRole({ id: 'R-giver' }), makeRole({ id: 'R-bare' })] });
  const was = makeRoleMember({ roles: [on('R-bare', ['site'])] });
  const found = [['site', 'app', 'lost'], 'all' as const].map((projects) =>
    passes(space, makeGiver('site'), { was, now: { ...was, roles: [on('R-bare', projects)] } }),
  );
  assert.deepEqual(found, [
    [{ project: 'app' }, { project: 'lost' }],
    [{ project: 'app' }, { project: 'crm' }, { project: '*' }],
  ]);
});

test('a project that a wide role shows the member is the giver’s to see too', () => {
  const change = { was: makeRoleMember(), now: makeRoleMember({ roles: [on('R-wide', ['site'])] }) };
  assert.deepEqual(passes(givingSpace({}), makeGiver('site'), change), [
    { project: 'app' },
    { project: 'crm' },
    { project: '*' },
    ...LACKS_RISKS,
  ]);
});

test('a project newly named is asked about, though a wide role shows it to the member already', () => {
  const was = makeRoleMember({ roles: [on('R-wide', ['site'])] });
  const now = { ...was, roles: [...was.roles, on('R-risks', ['app'])] };
  assert.deepEqual(passes(givingSpace(RISKS.can), makeGiver('site'), { was, now }), [
    { project: 'app' },
    ...LACKS_RISKS,
  ]);
});

test('a role that reaches everyone, or one’s own teams, is asked on every project, whatever the member has', () => {
  const found = (['all', 'people'] as const).map((whose) => {
    const [seen, every] = [rowOf('load', ['see'], whose), rowOf('load', ['see'], 'all')];
    const roles = [
      { id: 'R-giver', can: every },
      { id: 'R-one', can: seen },
      { id: 'R-other', can: seen },
    ].map(makeRole);
    const giver = { ...makeGiver(), except: [apart(['app'], rowOf('load', []))] };
    const was = makeRoleMember({ roles: [on('R-one')] });
    const now = { ...was, roles: [...was.roles, on('R-other', ['site'])] };
    return passes(makeRoleSpace({ roles }), giver, { was, now });
  });
  assert.deepEqual(found, [[{ kind: 'load', act: 'see' }], [{ kind: 'load', act: 'see' }]]);
});

test('a reach that goes while a wider one stays takes nothing away', () => {
  const now = makeRoleMember({ roles: [on('R-wide', ['site'])] });
  const was = { ...now, roles: [...now.roles, on('R-risks', ['site'])] };
  assert.deepEqual(passes(givingSpace({}), makeGiver(), { was, now }), []);
});

test('an exception for all projects is misplaced nowhere, though the member has a role on one', () => {
  const was = makeRoleMember({ roles: [on('member', ['site'])] });
  const now = { ...was, except: [apart('all', rowOf('payments', ['see']))] };
  assert.deepEqual(passes(givingSpace(), makeOwner(), { was, now }), []);
});

test('a role on one project that reaches every one is given by who has it on every one', () => {
  const change = { was: null, now: makeRoleMember({ roles: [on('R-wide', ['site'])] }) };
  const shut = { ...makeGiver(), except: [apart(['app'], rowOf('risks', []))] };
  const found = [makeGiver(), shut].map((giver) => passes(givingSpace(WIDE.can), giver, change));
  assert.deepEqual(found, [[], LACKS_RISKS]);
});

test('a role the workspace does not have is given by nobody, stays where it is, and goes with who leaves', () => {
  const [none, lost] = [makeRoleMember(), makeRoleMember({ roles: [on('R-gone', ['site'])] })];
  const found = [
    { was: none, now: lost },
    { was: lost, now: none },
    { was: lost, now: lost },
    { was: lost, now: null },
  ].map((change) => passes(givingSpace(), makeOwner(), change));
  assert.deepEqual(found, [[{ role: 'R-gone' }], [], [], []]);
});

test('nobody is made the owner by a change of their access, and the owner stays one', () => {
  const [member, owner] = [makeRoleMember(), makeOwner()];
  const found = [member, owner].map((was) => passes(givingSpace(), owner, { was, now: owner }));
  assert.deepEqual(found, [[{ role: 'owner' }], []]);
});

test('an exception is given by one who has what it opens, and closes only what its giver has', () => {
  const was = makeRoleMember({ roles: [on('member', ['site'])] });
  const change = (can: RoleRows): Parameters<typeof passes>[2] => ({
    was,
    now: { ...was, except: [apart(['site'], can)] },
  });
  const found = [rowOf('payments', ['see']), rowOf('risks', []), rowOf('meetings', ['see'])].map((can) =>
    passes(givingSpace(), makeGiver(), change(can)),
  );
  const poor = passes(givingSpace(rowOf('knowledge', ['see'])), makeGiver(), change(rowOf('risks', [])));
  assert.deepEqual([...found, poor], [LACKS_PAY, [], [], LACKS_RISKS]);
});

test('a row of an exception that stays as it was is not asked about, and one that is changed is', () => {
  const pay = rowOf('payments', ['see']);
  const was = makeRoleMember({ roles: [on('member', ['site'])], except: [apart(['site'], pay)] });
  const found = [
    { ...pay, ...rowOf('risks', []) },
    rowOf('payments', ['see', 'change']),
    rowOf('payments', ['see'], 'all'),
  ].map((can) => passes(givingSpace(), makeGiver(), { was, now: { ...was, except: [apart(['site'], can)] } }));
  assert.deepEqual(found, [[], [...LACKS_PAY, { kind: 'payments', act: 'change' }], LACKS_PAY]);
});

test('an exception for all projects is another than the one that names them, though it gives the same today', () => {
  const pay = rowOf('payments', ['see']);
  const [named, every] = [['site', 'app', 'crm', '*'], 'all' as const].map((projects) =>
    makeRoleMember({ roles: [on('member')], except: [apart(projects, pay)] }),
  );
  assert.ok(named && every);
  const found = [named, every].map((was) => passes(givingSpace(), makeGiver(), { was, now: every }));
  assert.deepEqual(found, [LACKS_PAY, []]);
});

test('an exception is put only where the member has a role that is there', () => {
  const was = makeRoleMember({ roles: [on('member', ['site']), on('R-gone', ['app'])] });
  const now = { ...was, except: [apart(['site', 'app'], rowOf('payments', ['see']))] };
  const found = [was, now].map((one) => passes(givingSpace(), makeOwner(), { was: one, now }));
  assert.deepEqual(found, [[{ except: 'payments' }], []]);
});

test('an exception left where a role is gone goes and comes back with its person, and nobody brings another', () => {
  const roles = [on('member', ['site'])];
  const there = makeRoleMember({ roles, except: [apart(['app'], rowOf('payments', ['see']))] });
  const left = makeRoleMember({ ...there, state: 'left' });
  const found = [
    { was: there, now: left },
    { was: left, now: there },
    { was: left, now: { ...there, except: [apart(['app'], rowOf('risks', []))] } },
  ].map((change) => passes(givingSpace(), makeOwner(), change));
  assert.deepEqual(found, [[], [], [{ except: 'risks' }]]);
});

test('an exception where the member has no role is only misplaced: its acts are not asked about', () => {
  const was = makeRoleMember({ roles: [on('member', ['site'])] });
  const now = { ...was, except: [apart(['app'], rowOf('contracts', ['change'], 'own'))] };
  assert.deepEqual(passes(givingSpace(), makeGiver(), { was, now }), [{ except: 'contracts' }]);
});

test('what a role holds under an exception that closes it is the giver’s to have too', () => {
  const except = [apart(['site'], rowOf('payments', []))];
  const now = makeRoleMember({ roles: [on('R-risks', ['site'])], except });
  const was = { ...now, roles: [on('R-pay', ['site']), on('R-risks', ['site'])] };
  assert.deepEqual(passes(givingSpace(), makeGiver(), { was, now }), LACKS_PAY);
});

test('a role is removed by one who has what each of its people loses and gains, one who left too', () => {
  const paid = makeRoleMember({ person: 'lee', state: 'left', roles: [on('R-pay', ['site'])] });
  const removal = { members: [makeNamedMember(), paid], from: 'R-pay', to: 'R-risks' };
  const found = [
    removes(givingSpace(), makeGiver(), removal),
    removes(givingSpace(PAID), makeGiver(), removal),
    removes(givingSpace(), makeGiver(), { ...removal, to: null }),
    removes(givingSpace(), makeGiver(), { ...removal, from: 'R-risks', to: 'R-pay' }),
    removes(givingSpace(), makeOwner(), { ...removal, to: 'R-gone' }),
  ];
  assert.deepEqual(found, [LACKS_PAY, [], LACKS_PAY, [], []]);
});

/** The member's role with this kind of money closed in it, its reach as said. */
function makeClosed(kind: 'payments' | 'contracts', whose: 'all' | 'own'): ReturnType<typeof makeRole> {
  return makeRole({ id: 'member', name: null, can: rowOf(kind, [], whose) });
}

/** Dana with the member's role on the site, who sees the money by hand. */
const BY_HAND = makeNamedMember({ access: { areas: { money: 'view' }, projects: ['site'] } });

test('a role is changed by one who has what each of its people gains through an area set by hand', () => {
  const change = { members: [makeRoleMember(), BY_HAND], role: makeClosed('payments', 'all') };
  const found = [
    alters(givingSpace(), makeGiver(), change),
    alters(givingSpace(), makeGiver(), { ...change, members: [{ ...BY_HAND, state: 'left' }] }),
    alters(givingSpace(PAID), makeGiver(), change),
    alters(givingSpace({ ...GIVES, ...rowOf('payments', ['see'], 'all') }), makeGiver(), change),
    alters(givingSpace(), makeOwner(), change),
    alters(givingSpace(), makeGiver(), { ...change, members: [makeNamedMember()] }),
    alters(givingSpace(), makeGiver(), { ...change, role: { ...change.role, id: 'R-pay' } }),
  ];
  assert.deepEqual(found, [LACKS_PAY, LACKS_PAY, LACKS_PAY, [], [], [], []]);
});

test('a role changed for somebody with another role too asks the giver for what changes, never for the other', () => {
  const [space, deal] = [givingSpace(), makeRole({ id: 'R-deal', can: rowOf('contracts', ['see']) })];
  const members = [makeRoleMember({ roles: [on('R-deal', ['site']), on('R-pay', ['site'])] })];
  const found = [deal, { ...deal, can: rowOf('plan', ['see']) }].map((role) =>
    alters({ ...space, roles: [...space.roles, deal] }, makeGiver(), { members, role }),
  );
  assert.deepEqual(found, [[], LACKS_CONTRACTS]);
});

test('what an area set by hand reaches no more is asked about as what it comes to reach', () => {
  const [space, own] = [givingSpace(), makeClosed('contracts', 'own')];
  const narrowed = { ...space, roles: [...space.roles, own] };
  const found = [
    alters(space, makeGiver(), { members: [BY_HAND], role: own }),
    alters(narrowed, makeGiver(), { members: [BY_HAND], role: readyRole('member') }),
    alters(narrowed, makeGiver(), { members: [BY_HAND], role: own }),
  ];
  assert.deepEqual(found, [LACKS_CONTRACTS, LACKS_CONTRACTS, []]);
});
