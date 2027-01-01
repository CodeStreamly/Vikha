// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a member may do, on which projects and with whose records, and which of their roles, exceptions or the right to
 * what is one's own gives it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { RoleAsk, RoleMember } from '../src/memberRoles.ts';
import { gives, may, peopleFor, projectsFor, seesProjectByRoles } from '../src/rights.ts';
import { ROLE_KINDS } from '../src/roleKinds.ts';
import { apart, makeNamedMember, makeOwner, makeRole, makeRoleMember, makeRoleSpace, on, rowOf } from './roleSpaces.ts';

/** The three projects and the one still to come. */
const PLACES = ['site', 'app', 'crm', '*'];

/** Seeing the payments, the contracts and the load. */
const PAYMENTS = { kind: 'payments', act: 'see' } as const;
const CONTRACTS = { kind: 'contracts', act: 'see' } as const;
const LOAD = { kind: 'load', act: 'see' } as const;

/** A role of the workspace's own that reaches every project's payments. */
const WIDE = makeRole({ id: 'R-wide', can: rowOf('payments', ['see', 'change'], 'all') });

/** The places where the member may do this. */
function placesOf(member: RoleMember, ask: RoleAsk, space = makeRoleSpace()): string[] {
  return PLACES.filter((project) => may(space, member, { ...ask, project }));
}

test('a role counts on the projects it is given on, and one on every project counts on those to come', () => {
  const places = [on('manager', ['site', 'crm']), on('manager')].map((role) =>
    placesOf(makeRoleMember({ roles: [role] }), PAYMENTS),
  );
  assert.deepEqual(places, [['site', 'crm'], PLACES]);
});

test('of several roles every one that gives an act is named, the widest first and one’s own last', () => {
  const member = makeRoleMember({ roles: [on('member', ['site']), on('office'), on('sponsor', ['site'])] });
  const sources = [LOAD, PAYMENTS].map((ask) => gives(makeRoleSpace(), member, { ...ask, project: 'site' }));
  assert.deepEqual(sources, [
    [
      { by: 'office', whose: 'all' },
      { by: 'member', whose: 'projects' },
      { by: 'self', whose: 'own' },
    ],
    [{ by: 'sponsor', whose: 'projects' }],
  ]);
});

test('asked on no project, a right is had when it is had on any, and each source is named once', () => {
  const some = makeRoleMember({ roles: [on('finance', ['site', 'app'])] });
  const every = makeRoleMember({ roles: [on('finance')] });
  assert.deepEqual(gives(makeRoleSpace(), some, PAYMENTS), [{ by: 'finance', whose: 'projects' }]);
  assert.equal(may(makeRoleSpace({ projects: [] }), every, PAYMENTS), true);
});

test('an act that the kind does not offer is nobody’s, the owner’s neither', () => {
  assert.deepEqual(gives(makeRoleSpace(), makeOwner(), { kind: 'plan', act: 'delete' }), []);
});

test('the owner may everything everywhere, and no exception narrows it', () => {
  const owner = makeRoleMember({ role: 'owner', except: [apart('all', rowOf('payments', []))] });
  const space = makeRoleSpace();
  const refused = ROLE_KINDS.flatMap(({ id, acts }) => acts.filter((act) => !may(space, owner, { kind: id, act })));
  assert.deepEqual(
    [refused, gives(space, owner, { ...PAYMENTS, project: 'app' }), peopleFor(space, owner, CONTRACTS)],
    [[], [{ by: 'owner', whose: 'all' }], 'all'],
  );
});

test('one who left, and one who is no member, may nothing and see no project', () => {
  const space = makeRoleSpace();
  const gone = [makeRoleMember({ state: 'left', roles: [on('manager')] }), null];
  const found = gone.flatMap((member) => [may(space, member, PAYMENTS), seesProjectByRoles(space, member, 'site')]);
  assert.deepEqual(found, [false, false, false, false]);
});

test('everybody on the team does what is theirs with what is about themselves, whatever their roles', () => {
  const member = makeRoleMember({ roles: [on('observer', ['site'])] });
  const space = makeRoleSpace();
  assert.deepEqual(gives(space, member, CONTRACTS), [{ by: 'self', whose: 'own' }]);
  assert.deepEqual(
    [may(space, member, { kind: 'contracts', act: 'change' }), may(space, member, { kind: 'timeOff', act: 'create' })],
    [false, true],
  );
});

test('one’s own is for people on the team, and a task of theirs only where they have a role', () => {
  const roles = [on('observer', ['site'])];
  const own: RoleAsk = { kind: 'tasks', act: 'change' };
  const outsiders = [null, 'stranger'].map((person) =>
    may(makeRoleSpace(), makeRoleMember({ roles, person }), CONTRACTS),
  );
  assert.deepEqual(outsiders, [false, false]);
  assert.deepEqual(placesOf(makeRoleMember({ roles }), own), ['site']);
  assert.deepEqual(
    [may(makeRoleSpace(), makeRoleMember({ roles }), own), may(makeRoleSpace(), makeRoleMember(), own)],
    [true, false],
  );
});

test('an exception stands before the roles, on its projects only', () => {
  const rows = { ...rowOf('payments', ['see']), ...rowOf('risks', []) };
  const member = makeRoleMember({ roles: [on('member')], except: [apart(['site'], rows)] });
  const sources = gives(makeRoleSpace(), member, { ...PAYMENTS, project: 'site' });
  const risks = placesOf(member, { kind: 'risks', act: 'see' });
  assert.deepEqual(sources, [{ by: 'except', whose: 'projects' }]);
  assert.deepEqual([placesOf(member, PAYMENTS), risks], [['site'], ['app', 'crm', '*']]);
});

test('the exception that names a project counts before the one for all of them, whatever their order', () => {
  const except = [apart('all', rowOf('payments', ['see'])), apart(['app'], rowOf('payments', []))];
  const roles = [on('member', ['site', 'app'])];
  const places = [except, except.toReversed()].map((held) =>
    placesOf(makeRoleMember({ roles, except: held }), PAYMENTS),
  );
  assert.deepEqual(places, [['site'], ['site']]);
});

test('an exception for one kind leaves the other kinds to the roles', () => {
  const member = makeRoleMember({ roles: [on('sponsor')], except: [apart('all', rowOf('risks', []))] });
  assert.deepEqual(placesOf(member, PAYMENTS), PLACES);
});

test('an exception for all projects gives beside any role of theirs, but not where the role they had is gone', () => {
  const except = [apart('all', rowOf('payments', ['see'], 'all'))];
  const held = [[on('member', ['site'])], [on('member', ['site']), on('R-gone', ['app'])], [on('R-gone', ['app'])]].map(
    (roles) => placesOf(makeRoleMember({ roles, except }), PAYMENTS),
  );
  assert.deepEqual(held, [PLACES, ['site', 'crm', '*'], []]);
});

test('an exception for named projects gives nothing where the member has no role', () => {
  const except = [apart(['app'], rowOf('payments', ['see'], 'all'))];
  assert.deepEqual(placesOf(makeRoleMember({ roles: [on('member', ['site'])], except }), PAYMENTS), []);
});

test('where a member’s role is gone an exception only cuts what their other roles give there', () => {
  const wide = makeRole({ can: { ...rowOf('payments', ['see', 'change'], 'all'), ...rowOf('load', ['see'], 'all') } });
  const cut = { ...rowOf('payments', ['see', 'delete'], 'all'), ...rowOf('load', ['see'], 'people') };
  const roles = [on('R-gone', ['site']), on('R-1', ['app'])];
  const member = makeRoleMember({ roles, except: [apart(['site'], cut)] });
  const space = makeRoleSpace({ roles: [wide] });
  const places = (['see', 'change', 'delete'] as const).map((act) => placesOf(member, { ...PAYMENTS, act }, space));
  assert.deepEqual(places, [PLACES, ['app', 'crm', '*'], []]);
  assert.deepEqual(gives(space, member, { ...LOAD, project: 'site' }), [
    { by: 'R-1', whose: 'people' },
    { by: 'self', whose: 'own' },
  ]);
});

test('a role’s narrower reach stays when a wider exception cuts its acts', () => {
  const space = makeRoleSpace({ roles: [makeRole({ can: rowOf('load', ['see'], 'people') })] });
  const roles = [on('R-gone', ['site']), on('R-1', ['app'])];
  const member = makeRoleMember({ person: null, roles, except: [apart(['site'], rowOf('load', ['see'], 'all'))] });
  assert.deepEqual(gives(space, member, { ...LOAD, project: 'site' }), [{ by: 'R-1', whose: 'people' }]);
});

test('a role that an exception cuts to its own projects reaches no project it is not given on', () => {
  const roles = [on('R-gone', ['site']), on('R-wide', ['app'])];
  const member = makeRoleMember({ roles, except: [apart(['site'], rowOf('payments', ['see']))] });
  assert.deepEqual(placesOf(member, PAYMENTS, makeRoleSpace({ roles: [WIDE] })), ['app', 'crm', '*']);
});

test('a row that reaches everyone, or one’s own teams, counts on every project; any other where the role is given', () => {
  const led = makeRole({ id: 'R-led', can: rowOf('load', ['see'], 'people') });
  const space = makeRoleSpace({ roles: [WIDE, led] });
  const roles = [on('R-wide', ['site']), on('R-led', ['app']), on('observer', ['crm'])];
  const member = makeRoleMember({ person: null, roles });
  const places = [PAYMENTS, LOAD, { kind: 'risks', act: 'see' } as const].map((ask) => placesOf(member, ask, space));
  assert.deepEqual(places, [PLACES, PLACES, ['crm']]);
});

test('a client is bound to their projects, and an exception opens nothing that is not for clients', () => {
  const rows = { ...rowOf('reports', ['see'], 'all'), ...rowOf('payments', ['see']), ...rowOf('requests', []) };
  const held = { roles: [on('client', ['site'])], except: [apart('all', rows)] };
  const client = makeRoleMember({ person: null, role: 'client', ...held });
  const kinds = ROLE_KINDS.map(({ id }) => id).filter((kind) => may(makeRoleSpace(), client, { kind, act: 'see' }));
  assert.deepEqual(kinds, ['charters', 'acceptance', 'reports']);
  assert.deepEqual(placesOf(client, { kind: 'reports', act: 'see' }), ['site']);
});

test('a project is seen by a role on it or by one that reaches every project, not by one that reaches every person', () => {
  const space = makeRoleSpace({ roles: [WIDE, makeRole({ can: rowOf('contracts', ['see'], 'all') })] });
  const seen = ['observer', 'R-wide', 'R-1', 'R-gone'].map((role) => {
    const member = makeRoleMember({ roles: [on(role, ['site'])] });
    return PLACES.filter((project) => seesProjectByRoles(space, member, project));
  });
  assert.deepEqual(seen, [['site'], PLACES, ['site'], []]);
  assert.equal(seesProjectByRoles(space, makeOwner(), 'site'), true);
  const outsider = makeRoleMember({ person: null, roles: [on('R-1', ['site'])] });
  assert.equal(seesProjectByRoles(space, outsider, 'site'), true);
});

test('the projects of an act are every one when it is had on those to come too, else the ones it is had on', () => {
  const held = [
    { roles: [on('finance')] },
    { roles: [on('finance', ['site', 'app', 'crm'])] },
    { roles: [on('finance')], except: [apart(['app'], rowOf('payments', []))] },
    { roles: [] },
  ].map((over) => projectsFor(makeRoleSpace(), makeRoleMember(over), PAYMENTS));
  assert.deepEqual(held, ['all', ['site', 'app', 'crm'], ['site', 'crm'], []]);
});

test('the people of a role’s projects are reached, each once, and everybody by a role on every project', () => {
  const people = [on('manager', ['site', 'app']), on('manager'), on('office', ['crm']), on('observer', ['app'])].map(
    (role) => peopleFor(makeRoleSpace(), makeRoleMember({ roles: [role] }), LOAD),
  );
  assert.deepEqual(people, [['dana', 'omar', 'nadia'], 'all', 'all', ['dana']]);
});

test('the people of the teams one leads are reached by a role that says so, where the workspace keeps teams', () => {
  const teams = [{ lead: 'dana', members: ['lee'] }];
  const lead = makeRoleMember({ roles: [on('resources', ['crm'])] });
  const people = [
    peopleFor(makeRoleSpace({ teams }), lead, LOAD),
    peopleFor(makeRoleSpace({ teams }), { ...lead, person: 'omar' }, LOAD),
    peopleFor(makeRoleSpace({ teams: undefined }), lead, LOAD),
    peopleFor(makeRoleSpace({ teams }), makeRoleMember({ roles: [on('manager', ['app'])] }), LOAD),
  ];
  assert.deepEqual(people, [['dana', 'lee'], ['omar'], ['dana'], ['nadia', 'dana']]);
});

test('one not on the team reaches the people of their role’s projects and no one of their own', () => {
  const space = makeRoleSpace({ roles: [makeRole({ can: rowOf('people', ['see'], 'own') })] });
  const guest = makeRoleMember({ person: null, roles: [on('member', ['site']), on('R-1')] });
  const people = [guest, null].map((member) => peopleFor(space, member, { kind: 'people', act: 'see' }));
  assert.deepEqual(people, [['dana', 'omar'], []]);
});

test('nobody decides on a record of their own, whatever their roles say, but the owner', () => {
  const decide = { kind: 'timeOff', act: 'decide' } as const;
  const roles = [on('manager', ['site']), on('manager'), on('resources')];
  const reached = roles.map((role) => peopleFor(makeRoleSpace(), makeRoleMember({ roles: [role] }), decide));
  assert.deepEqual(reached, [['omar'], ['nadia', 'omar', 'lee'], ['lee']]);
  assert.equal(peopleFor(makeRoleSpace(), makeOwner(), decide), 'all');
});

test('nobody is reached by an act that a member has on nothing, themselves neither', () => {
  const member = makeRoleMember({ roles: [on('manager')] });
  assert.deepEqual(peopleFor(makeRoleSpace(), member, { kind: 'contracts', act: 'change' }), []);
});

test('one kept by a role’s name has that role’s rights as the workspace has it, and those of an area by hand', () => {
  const changed = makeRole({ id: 'member', name: null, can: rowOf('payments', ['see']) });
  const space = makeRoleSpace({ roles: [changed] });
  const byHand = makeNamedMember({ access: { areas: { money: 'view' }, projects: ['site'] } });
  assert.deepEqual(gives(space, makeNamedMember(), PAYMENTS), [{ by: 'member', whose: 'projects' }]);
  assert.deepEqual(gives(space, byHand, { kind: 'costs', act: 'see' }), [{ by: 'except', whose: 'projects' }]);
});
