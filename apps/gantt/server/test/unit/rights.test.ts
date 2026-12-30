// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One person's rights asked in every way there is: of a project, of no project, of a person and of themselves; kept to
 * one project, read over another plan, and told as what a digest of them is made of.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type Role, type RoleAct, type RoleRow, type RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { Rights, spaceOf, type PlanGround } from '../../src/domain/rights.ts';
import { rightsBy, rightsByEach } from '../rights.ts';

/** The site with Dana on it, the app with Lee, and Kim on no project. */
const GROUND: PlanGround = {
  projects: [
    { id: 'site', team: ['dana'] },
    { id: 'app', team: ['lee'] },
  ],
  people: [{ id: 'dana' }, { id: 'lee' }, { id: 'kim' }],
};

/** The workspace's own role that opens this. */
function makeRole(can: RoleRows): Role {
  return { id: 'R-1', name: 'Own', can };
}

/** Everybody's plan and tasks, and the days away of the people of its projects. */
const LEADING = makeRole({
  plan: { do: ['see', 'change'], whose: 'projects' },
  tasks: { do: ['see'], whose: 'own' },
  timeOff: { do: ['see', 'decide'], whose: 'projects' },
});

test('a right on some projects is theirs there and on any, never on another or on what is of no project', () => {
  const rights = rightsBy(LEADING, GROUND, { projects: ['app'] });
  assert.deepEqual(
    [undefined, 'app', 'site', null].map((project) => rights.may('plan', 'change', project)),
    [true, true, false, false],
  );
});

test('a right on every project reaches what is of none', () => {
  assert.equal(rightsBy(LEADING, GROUND).may('plan', 'change', null), true);
});

test('a right to one’s own alone is a right, and none to somebody else’s', () => {
  const rights = rightsBy(LEADING, GROUND, { person: 'dana' });
  assert.deepEqual(
    [
      rights.may('tasks', 'see', 'app'),
      rights.mayOthers('tasks', 'see', 'app'),
      rights.mayOthers('plan', 'see', 'app'),
    ],
    [true, false, true],
  );
});

test('people are reached by the projects the role is given on, everybody only by one given on all', () => {
  const some = rightsBy(LEADING, GROUND, { projects: ['app'] });
  const all = rightsBy(LEADING, GROUND);
  const asked = ['lee', 'dana', 'kim', null];
  assert.deepEqual(
    [
      asked.map((one) => some.mayFor('timeOff', 'decide', one)),
      asked.map((one) => all.mayFor('timeOff', 'decide', one)),
    ],
    [
      [true, false, false, false],
      [true, true, true, true],
    ],
  );
});

test('one’s own days are seen without a role, and decided about only by a role that reaches them', () => {
  const [other, own] = (['app', 'site'] as const).map((id) =>
    rightsBy(LEADING, GROUND, { projects: [id], person: 'dana' }),
  );
  assert.deepEqual(
    [other?.mayFor('timeOff', 'see', 'dana'), other?.mayByRole('timeOff', 'see', 'dana')],
    [true, false],
  );
  assert.deepEqual(
    [own?.mayByRole('timeOff', 'decide', 'dana'), own?.mayByRole('timeOff', 'decide', 'lee')],
    [true, false],
  );
});

test('kept to one project, rights reach that one alone, and none they did not have', () => {
  const all = rightsBy(LEADING, GROUND);
  const [app, none] = [all.within('app'), rightsBy(LEADING, GROUND, { projects: ['site'] }).within('app')];
  assert.deepEqual(
    [
      app.seen,
      app.projects('plan', 'see'),
      app.may('plan', 'see', 'site'),
      app.may('plan', 'see', null),
      app.sees(null),
      app.mayOthers('plan', 'see', 'site'),
    ],
    [['app'], ['app'], false, false, false, false],
  );
  assert.deepEqual([none.seen, none.projects('plan', 'see'), none.may('plan', 'see', 'app')], [[], [], false]);
  assert.deepEqual([all.isKeptWithin, app.isKeptWithin], [false, true]);
});

test('over another plan the same person reaches its people, still kept to the project they were kept to', () => {
  const moved = { ...GROUND, projects: [{ id: 'app', team: ['kim'] }] };
  const rights = rightsBy(LEADING, GROUND, { projects: ['app'] })
    .within('app')
    .over(moved);
  assert.deepEqual(
    [rights.mayFor('timeOff', 'see', 'kim'), rights.mayFor('timeOff', 'see', 'lee'), rights.isKeptWithin],
    [true, false, true],
  );
});

test('what is told of rights changes with a role’s tick, with a project and with a team, and with nothing else', () => {
  const told = (rights: Rights): string => JSON.stringify(rights.told);
  const same = told(rightsBy(LEADING, GROUND));
  const { plan, ...left } = LEADING.can;
  const others = [
    rightsBy(makeRole(left), GROUND),
    rightsBy(LEADING, GROUND, { projects: ['app'] }),
    rightsBy(LEADING, GROUND, { person: 'dana' }),
  ];
  const teams = (['dana', 'kim'] as const).map((id) =>
    told(rightsBy(LEADING, { ...GROUND, projects: [{ id: 'app', team: [id] }] }, { projects: ['app'] })),
  );
  assert.deepEqual(plan?.do, ['see', 'change']);
  assert.deepEqual(
    [told(rightsBy(LEADING, GROUND)) === same, others.map((one) => told(one) === same), teams[0] === teams[1]],
    [true, [false, false, false], false],
  );
});

test('one who is not in the workspace is nobody there and has no right', () => {
  const rights = new Rights(spaceOf(GROUND, [LEADING]), null);
  assert.deepEqual(
    [rights.person, rights.email, rights.isOwner, rights.may('plan', 'see'), rights.may('timeOff', 'see')],
    [null, '', false, false, false],
  );
});

test.each(['invited', 'left'] as const)('somebody %s has no right and sees no project', (state) => {
  const member = workspaceMember({ email: '', person: 'dana', role: 'owner', access: {} });
  const rights = new Rights(spaceOf(GROUND, []), { ...member, state });
  assert.deepEqual([rights.isOwner, rights.seen, rights.may('plan', 'see')], [false, [], false]);
});

test('a role that reaches one’s own records gives what not everybody has: one’s own card, agreement and days', () => {
  const own = (...acts: RoleAct[]): RoleRow => ({ do: ['see', ...acts], whose: 'own' });
  const by = (can: RoleRows): Rights => rightsByEach([[can, 'all']], GROUND, 'dana');
  const ticked = by({ people: own('change'), contracts: own('change'), timeOff: own('change', 'decide') });
  const asks = [
    ['people', 'change'],
    ['contracts', 'change'],
    ['timeOff', 'decide'],
    ['timeOff', 'change'],
  ] as const;
  const held = (rights: Rights, whose: string): boolean[] =>
    asks.map(([kind, act]) => rights.mayByRole(kind, act, whose));
  assert.deepEqual(
    [held(ticked, 'dana'), held(ticked, 'lee'), held(by({ plan: own() }), 'dana')],
    [
      [true, true, true, false],
      [false, false, false, false],
      [false, false, false, false],
    ],
  );
});
