// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One person's rights asked in every way there is: of a project, of no project, of a person and of themselves; kept to
 * one project, read over another plan, and told as what a digest of them is made of.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type Role, type RoleAct, type RoleRow, type RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { OWNERS_RIGHTS, Rights, spaceOf, type PlanGround } from '../../src/domain/rights.ts';
import { EVERYTHING, only } from '../oneRight.ts';
import { rightsBy, rightsByEach, TWO_PROJECTS } from '../rights.ts';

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
  const rights = rightsBy(LEADING, TWO_PROJECTS, { projects: ['app'] });
  assert.deepEqual(
    [undefined, 'app', 'site', null].map((project) => rights.may('plan', 'change', project)),
    [true, true, false, false],
  );
});

test('a right on every project reaches what is of none', () => {
  assert.equal(rightsBy(LEADING, TWO_PROJECTS).may('plan', 'change', null), true);
});

test('what is of no project is theirs only with the right on every one: closed on one, it is closed there too', () => {
  const none = { do: [], whose: 'projects' as const };
  const but = (id: string): Rights =>
    rightsBy(LEADING, TWO_PROJECTS, { except: [{ projects: [id], can: { plan: none } }] });
  const asked = ['site', 'app', null, undefined];
  assert.deepEqual(
    [but('site'), but('app')].map((rights) => asked.map((project) => rights.may('plan', 'change', project))),
    [
      [false, true, false, true],
      [true, false, false, true],
    ],
  );
  assert.deepEqual(
    asked.map((project) => but('site').mayOthers('plan', 'change', project)),
    [false, true, false, true],
  );
});

test('a project closed whole to one who reaches every other by their role is not seen, nor is what is of none', () => {
  const planning = makeRole({ plan: { do: ['see'], whose: 'all' } });
  const except = [{ projects: ['app'], can: { plan: { do: [], whose: 'all' as const } } }];
  const rights = rightsBy(planning, TWO_PROJECTS, { projects: [], except });
  assert.deepEqual([rights.seen, rights.sees('app'), rights.sees(null)], [['site'], false, false]);
});

test('a right to one’s own alone is a right, and none to somebody else’s', () => {
  const rights = rightsBy(LEADING, TWO_PROJECTS, { person: 'dana' });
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
  const some = rightsBy(LEADING, TWO_PROJECTS, { projects: ['app'] });
  const all = rightsBy(LEADING, TWO_PROJECTS);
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
    rightsBy(LEADING, TWO_PROJECTS, { projects: [id], person: 'dana' }),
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
  const all = rightsBy(LEADING, TWO_PROJECTS);
  const [app, none] = [all.within('app'), rightsBy(LEADING, TWO_PROJECTS, { projects: ['site'] }).within('app')];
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

/** The site, where Dana works and Lee holds an invoice task alone; Kim holds one of each. */
const INVOICED: PlanGround = {
  projects: [{ id: 'site', team: ['dana', 'kim', 'lee'] }],
  people: TWO_PROJECTS.people,
  items: [
    { project: 'site', assignee: 'dana' },
    { project: 'site', assignee: 'lee', invoice: true },
    { project: 'site', assignee: 'kim', invoice: true },
    { project: 'site', assignee: 'kim' },
    { project: 'app', assignee: 'lee' },
  ],
};

test('somebody an invoice task alone puts on a project is of it only for one who sees its payments', () => {
  const [leading, paid] = [
    makeRole(LEADING.can),
    makeRole({ ...LEADING.can, payments: { do: ['see'], whose: 'projects' } }),
  ];
  const reached = [leading, paid].map((role) => {
    const rights = rightsBy(role, INVOICED, { projects: ['site'] });
    return ['dana', 'kim', 'lee'].filter((person) => rights.mayFor('timeOff', 'decide', person));
  });
  assert.deepEqual(reached, [
    ['dana', 'kim'],
    ['dana', 'kim', 'lee'],
  ]);
});

test('somebody whose invoice is on one project is still of the other, where they have work', () => {
  const ground = { ...INVOICED, projects: [...INVOICED.projects, { id: 'app', team: ['lee'] }] };
  const reached = [['site'], ['app']].map((projects) =>
    rightsBy(LEADING, ground, { projects }).mayFor('timeOff', 'decide', 'lee'),
  );
  assert.deepEqual(reached, [false, true]);
});

test('an invoice task given to somebody else changes nothing that is told of rights without the payments', () => {
  const givenTo = (assignee: string | null): PlanGround => ({
    ...INVOICED,
    projects: [{ id: 'site', team: ['dana', ...(assignee === null ? [] : [assignee])] }],
    items: [
      { project: 'site', assignee: 'dana' },
      { project: 'site', assignee, invoice: true },
    ],
  });
  const told = ['lee', 'kim', null].map((assignee) =>
    JSON.stringify(rightsBy(LEADING, givenTo(assignee), { projects: ['site'] }).told),
  );
  assert.equal(new Set(told).size, 1);
});

test('over another plan the same person reaches its people, still kept to the project they were kept to', () => {
  const moved = { ...TWO_PROJECTS, projects: [{ id: 'app', team: ['kim'] }] };
  const rights = rightsBy(LEADING, TWO_PROJECTS, { projects: ['app'] })
    .within('app')
    .over(moved);
  assert.deepEqual(
    [rights.mayFor('timeOff', 'see', 'kim'), rights.mayFor('timeOff', 'see', 'lee'), rights.isKeptWithin],
    [true, false, true],
  );
});

test('what is told of rights changes with a role’s tick, with a project and with a team, and with nothing else', () => {
  const told = (rights: Rights): string => JSON.stringify(rights.told);
  const same = told(rightsBy(LEADING, TWO_PROJECTS));
  const { plan, ...left } = LEADING.can;
  const others = [
    rightsBy(makeRole(left), TWO_PROJECTS),
    rightsBy(LEADING, TWO_PROJECTS, { projects: ['app'] }),
    rightsBy(LEADING, TWO_PROJECTS, { person: 'dana' }),
  ];
  const teams = (['dana', 'kim'] as const).map((id) =>
    told(rightsBy(LEADING, { ...TWO_PROJECTS, projects: [{ id: 'app', team: [id] }] }, { projects: ['app'] })),
  );
  assert.deepEqual(plan?.do, ['see', 'change']);
  assert.deepEqual(
    [told(rightsBy(LEADING, TWO_PROJECTS)) === same, others.map((one) => told(one) === same), teams[0] === teams[1]],
    [true, [false, false, false], false],
  );
});

test('what is told of rights changes with each act of each kind a role ticks', () => {
  const told = (role: Role): string => JSON.stringify(rightsBy(role, TWO_PROJECTS).told.open);
  const nothing = told({ ...makeRole({}), id: 'member' });
  assert.deepEqual(
    EVERYTHING.filter((tick) => told(only(tick)) === nothing),
    [],
  );
});

test('the owner’s rights with nobody named are the owner’s, and of no address and no person', () => {
  assert.deepEqual([OWNERS_RIGHTS.isOwner, OWNERS_RIGHTS.email, OWNERS_RIGHTS.person], [true, '', null]);
});

test('one who is not in the workspace is nobody there and has no right', () => {
  const rights = new Rights(spaceOf(TWO_PROJECTS, [LEADING]), null);
  assert.deepEqual(
    [rights.person, rights.email, rights.isOwner, rights.may('plan', 'see'), rights.may('timeOff', 'see')],
    [null, '', false, false, false],
  );
});

test.each(['invited', 'left'] as const)('somebody %s has no right and sees no project', (state) => {
  const member = workspaceMember({ email: '', person: 'dana', role: 'owner', access: {} });
  const rights = new Rights(spaceOf(TWO_PROJECTS, []), { ...member, state });
  assert.deepEqual([rights.isOwner, rights.seen, rights.may('plan', 'see')], [false, [], false]);
});

test('a role that reaches one’s own records gives what not everybody has: one’s own card, agreement and days', () => {
  const own = (...acts: RoleAct[]): RoleRow => ({ do: ['see', ...acts], whose: 'own' });
  const by = (can: RoleRows): Rights => rightsByEach([[can, 'all']], TWO_PROJECTS, 'dana');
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
