// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Nobody gives more than they have by a role they give or change, nor changes their own role or their own access. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { RoleAct, RoleWhose } from '../src/roleKinds.ts';
import { readyRole } from '../src/roles.ts';
import { adds, assigns, beyond, changesRole } from '../src/rolesGiven.ts';
import { makeOwner, makeRole, makeRoleMember, makeRoleSpace, on, rowOf } from './roleSpaces.ts';

/** A role that sees the payments, and what one who does not have it lacks. */
const PAY = makeRole({ id: 'R-pay', can: rowOf('payments', ['see']) });
const LACKS_PAY = [{ kind: 'payments', act: 'see' }];

/** The workspace with a role that changes roles. */
const GIVING = makeRoleSpace({ roles: [makeRole({ id: 'R-giver', can: rowOf('roles', ['see', 'change'], 'all') })] });

/** Nadia, who changes roles. */
const GIVER = makeRoleMember({ person: 'nadia', roles: [on('R-giver'), on('observer')] });

/** A role that sees the load, as far as said. */
function loadRole(whose: RoleWhose): ReturnType<typeof makeRole> {
  return makeRole({ can: rowOf('load', ['see'], whose) });
}

test('a role is given by one who has all it opens on the projects it is given on, every one when none are said', () => {
  const lead = makeRoleMember({ roles: [on('manager', ['site'])] });
  const found = [
    { role: readyRole('observer'), projects: ['site'] },
    { role: PAY, projects: ['site', 'app'] },
    { role: PAY },
    { role: PAY, projects: 'all' as const },
  ].map((offer) => beyond(makeRoleSpace(), lead, offer));
  assert.deepEqual(found, [[], LACKS_PAY, LACKS_PAY, LACKS_PAY]);
  assert.deepEqual(beyond(makeRoleSpace(), makeOwner(), { role: readyRole('finance') }), []);
});

test('a wider reach than the giver’s is beyond them, and the people of own teams take having the act for everyone', () => {
  const reaches: readonly RoleWhose[] = ['all', 'projects', 'people'];
  const found = [[on('resources'), on('manager')], [on('office')]].map((roles) =>
    reaches.filter((whose) => beyond(makeRoleSpace(), makeRoleMember({ roles }), { role: loadRole(whose) }).length > 0),
  );
  assert.deepEqual(found, [['all', 'people'], []]);
});

test('of one’s own a person gives what is everybody’s, and any other act only when they have it somewhere', () => {
  const rows = { ...rowOf('contracts', ['see', 'change'], 'own'), ...rowOf('timeOff', ['decide'], 'own') };
  const found = ['manager', 'finance'].map((id) =>
    beyond(makeRoleSpace(), makeRoleMember({ roles: [on(id, ['site'])] }), { role: makeRole({ can: rows }) }),
  );
  assert.deepEqual(found, [
    [
      { kind: 'contracts', act: 'change' },
      { kind: 'timeOff', act: 'decide' },
    ],
    [{ kind: 'timeOff', act: 'decide' }],
  ]);
});

test('a draft that calls itself a client’s hides none of its rows', () => {
  const role = makeRole({ from: 'member', can: PAY.can, client: true });
  assert.deepEqual(beyond(makeRoleSpace(), makeRoleMember({ roles: [on('member')] }), { role }), LACKS_PAY);
});

test('a change of a role asks of what it gives and of what it takes away, and not of what stays', () => {
  const lead = makeRoleMember({ roles: [on('manager')] });
  const paying = (acts: readonly RoleAct[]): ReturnType<typeof makeRole> =>
    makeRole({ can: { ...rowOf('contracts', ['see']), ...rowOf('payments', acts) } });
  const [paid, seen] = [paying(['see', 'decide']), paying(['see'])];
  const found = [
    { was: seen, role: paid },
    { was: paid, role: seen },
    { was: paid, role: paid },
    { was: loadRole('projects'), role: loadRole('all') },
    { was: loadRole('all'), role: loadRole('projects') },
    { was: null, role: seen },
  ].map((change) => adds(makeRoleSpace(), lead, change).map(({ kind, act }) => `${kind} ${act}`));
  assert.deepEqual(found, [
    ['payments decide'],
    ['payments decide'],
    [],
    ['load see'],
    ['load see'],
    ['contracts see'],
  ]);
});

test('a change of a role is asked on the projects it holds on', () => {
  const finance = makeRoleMember({ roles: [on('finance', ['site'])] });
  const found = [['site'], ['app']].map((projects) =>
    adds(makeRoleSpace(), finance, { was: makeRole({ id: 'R-pay' }), role: PAY, projects }),
  );
  assert.deepEqual(found, [[], LACKS_PAY]);
});

test('a role narrowed from everybody to one’s own asks nothing on no project', () => {
  const rows = (['all', 'own'] as const).map((whose) => makeRole({ can: rowOf('contracts', ['change'], whose) }));
  const found = rows.map((role) =>
    adds(makeRoleSpace(), makeRoleMember(), { was: rows[0] ?? null, role, projects: [] }),
  );
  assert.deepEqual(found, [[], []]);
});

test('a role that trades one act and one reach for others says each act once', () => {
  const was = makeRole({ can: { ...rowOf('people', ['see', 'delete'], 'people'), ...rowOf('costs', ['see']) } });
  const role = makeRole({ can: { ...rowOf('people', ['see', 'change']), ...rowOf('costs', ['change']) } });
  assert.deepEqual(adds(makeRoleSpace(), makeRoleMember({ roles: [on('observer')] }), { was, role }), [
    { kind: 'costs', act: 'change' },
    { kind: 'people', act: 'see' },
    { kind: 'people', act: 'change' },
    { kind: 'costs', act: 'see' },
    { kind: 'people', act: 'delete' },
  ]);
});

test('a role is changed by the owner, and by one who may change roles when it is not their own', () => {
  const lead = makeRoleMember({ roles: [on('manager')] });
  const found = [
    changesRole(GIVING, GIVER, 'R-pay'),
    changesRole(GIVING, GIVER, 'R-giver'),
    changesRole(GIVING, lead, 'R-pay'),
    changesRole(GIVING, makeOwner(), 'R-giver'),
  ];
  assert.deepEqual(found, [true, false, false, true]);
});

test('roles are given by the owner to anybody, and by one who may change roles to anybody but themselves and the owner', () => {
  const dana = makeRoleMember();
  const found = [
    assigns(GIVING, makeOwner(), dana),
    assigns(GIVING, GIVER, dana),
    assigns(GIVING, GIVER, GIVER),
    assigns(GIVING, GIVER, makeOwner()),
    assigns(GIVING, makeOwner(), makeOwner()),
    assigns(GIVING, makeRoleMember({ person: 'lee', roles: [on('manager')] }), dana),
  ];
  assert.deepEqual(found, [true, true, false, false, false, false]);
});

test('two who are not on the team are told apart by their emails, in any case', () => {
  const giver = { ...GIVER, person: null };
  const same = makeRoleMember({ person: null, email: giver.email.toUpperCase() });
  const other = makeRoleMember({ person: null, email: `other.${giver.email}` });
  assert.deepEqual([assigns(GIVING, giver, other), assigns(GIVING, giver, same)], [true, false]);
});

test('the owner gives roles to another seat of their own, and changes a role that their record holds', () => {
  const owner = makeRoleMember({ role: 'owner', roles: [on('R-pay')] });
  assert.deepEqual([assigns(GIVING, owner, makeRoleMember()), changesRole(GIVING, owner, 'R-pay')], [true, true]);
});

test('two emails that only capitals make alike are of two people', () => {
  const [dotted, dotless] = ['i', '\u0131'].map((letter) => ({ person: null, email: `${letter}.${GIVER.email}` }));
  assert.equal(assigns(GIVING, { ...GIVER, ...dotted }, makeRoleMember(dotless)), true);
});
