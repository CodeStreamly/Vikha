// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a filtered plan carries beside its records: the projects, hours, people and days away that describe them, the
 * plan's own facts as they were, and how much was left out of each part the plan holds.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttPlan } from '../src/plan.ts';
import { filterPlan } from '../src/planFilter.ts';
import {
  makeCardBy,
  makeCost,
  makeLogged,
  makePayment,
  makePerson,
  makePlan,
  makeTimeOff,
  makeUnplaced,
  makeWork,
  makeWorklog,
} from './plans.ts';

/** The day the filters are asked. */
const TODAY = '2026-12-03';

/** The ids of everyone named somewhere in the plan, and Ira, whom nothing names. */
const EVERYONE = ['dana', 'omar', 'nadia', 'lee', 'pat', 'kim', 'ola', 'ira'];

/** Dana's task on the site, Omar's on the app, and the money of both, each touched by somebody else. */
function makeWholePlan(): GanttPlan {
  const moved = { field: 'due' as const, from: null, to: '2026-12-11', by: 'nadia', at: '2026-11-20' };
  return makePlan({
    people: EVERYONE.map((id) => makePerson({ id, name: id })),
    projects: ['site', 'app', 'idle'].map((id) => ({ id, name: id, priority: 1, team: id === 'site' ? ['kim'] : [] })),
    items: [makeWork({ history: [moved] }), makeWork({ key: 'AC-2', project: 'app', assignee: 'omar' })],
    worklogs: [makeWorklog({ person: 'lee' }), makeWorklog({ key: 'AC-2', person: 'omar' })],
    timeOff: [
      makeTimeOff(),
      makeTimeOff({ from: '2027-01-04', to: '2027-01-05' }),
      makeTimeOff({ person: 'omar' }),
      makeTimeOff({ person: 'ira' }),
      makeTimeOff({ person: 'lee' }),
    ],
    payments: [makePayment({ log: [makeLogged('receipt.add', 'pat')] })],
    costs: [makeCost({ owner: 'ola' }), makeCost({ id: 'C-2', project: 'app', log: [makeLogged('cost.add', 'ira')] })],
    finance: { reporting: 'USD', rates: { USD: 1 }, paidShare: 1 },
  });
}

/** The ids of the projects, people and tasks with hours, and whose days away from when, that a filter leaves. */
function described(plan: GanttPlan): unknown[] {
  return [
    plan.projects.map(({ id }) => id),
    plan.people.map(({ id }) => id),
    plan.worklogs.map(({ key }) => key),
    plan.timeOff.map(({ person, from }) => [person, from]),
  ];
}

test('a project comes with its hours, everyone its records name, and the days away of those on its tasks', () => {
  const { plan, leftOut } = filterPlan(makeWholePlan(), { projects: ['site'] }, TODAY);
  assert.deepEqual(described(plan), [
    ['site'],
    ['dana', 'nadia', 'lee', 'pat', 'kim', 'ola'],
    ['AC-1'],
    [
      ['dana', '2026-12-09'],
      ['dana', '2027-01-04'],
    ],
  ]);
  assert.deepEqual(leftOut, { items: 1, payments: 0, costs: 1 });
});

test('a kept task still names what blocks it, left out by the filter or outside the plan', () => {
  const items = [makeWork({ blockedBy: ['AC-2', 'ZZ-1'] }), makeWork({ key: 'AC-2' })];
  const { plan } = filterPlan(makePlan({ items }), { task: 'AC-1' }, TODAY);
  assert.deepEqual(
    plan.items.map(({ key, blockedBy }) => [key, blockedBy]),
    [['AC-1', ['AC-2', 'ZZ-1']]],
  );
});

test('a period keeps only the days away in it', () => {
  const { plan } = filterPlan(makeWholePlan(), { projects: ['site'], to: '2026-12-31' }, TODAY);
  assert.deepEqual(described(plan)[3], [['dana', '2026-12-09']]);
});

test('a person asked for comes with their days away though no task is theirs, and a project with no record too', () => {
  const { plan } = filterPlan(makeWholePlan(), { people: ['lee'] }, TODAY);
  const idle = filterPlan(makeWholePlan(), { projects: ['idle'] }, TODAY);
  assert.deepEqual(
    [described(plan), described(idle.plan)],
    [
      [[], ['lee'], [], [['lee', '2026-12-09']]],
      [['idle'], [], [], []],
    ],
  );
});

test('a project comes for a payment or a procurement alone, and who logged a change on it is named', () => {
  const [paid, bought] = [
    filterPlan({ ...makeWholePlan(), items: [], costs: [] }, { from: '2026-12-15', to: '2026-12-15' }, TODAY),
    filterPlan({ ...makeWholePlan(), projects: makeWholePlan().projects.slice(1) }, { to: '2026-12-01' }, TODAY),
  ];
  assert.deepEqual(
    [described(paid.plan).slice(0, 2), described(bought.plan).slice(0, 2)],
    [
      [['site'], ['pat', 'kim']],
      [['app'], ['ola', 'ira']],
    ],
  );
});

test('the plan keeps its own day, reading and rates, and counts no part it does not hold', () => {
  const whole = makeWholePlan();
  const { plan } = filterPlan(whole, { projects: ['app'] }, TODAY);
  const bare = filterPlan(makePlan({ items: [makeWork()] }), { projects: ['app'] }, TODAY);
  assert.deepEqual(
    [plan.today, plan.asOf, plan.finance?.reporting, bare.leftOut, 'payments' in bare.plan, 'costs' in bare.plan],
    ['2026-12-03', '2026-12-03T09:00', 'USD', { items: 1 }, false, false],
  );
});

/** The whole plan with a check switched off in each project and in the workspace, a problem of the app's, and marks. */
function makeDecidedPlan(): GanttPlan {
  const said = { rule: 'overdue', at: '2026-12-03T14:05', comment: 'agreed' };
  const checks = [null, 'site', 'app'].map((project) => ({ ...said, project, on: false, by: 'pat' }));
  const dismissed = [{ ...said, id: 'overdue:AC-2', project: 'app', facts: '', returned: false, by: 'ira' }];
  const marks = { 'AC-1': { shared: true }, 'AC-2': { shared: true } };
  return { ...makeWholePlan(), payments: [], costs: [], checks, dismissed, marks };
}

test('a project comes with what was decided about it and the whole workspace, by whom, and the marks of its tasks', () => {
  const { plan } = filterPlan(makeDecidedPlan(), { projects: ['site'] }, TODAY);
  assert.deepEqual(
    [plan.checks?.map(({ project }) => project), plan.dismissed, plan.marks],
    [[null, 'site'], [], { 'AC-1': { shared: true } }],
  );
  const named = plan.people.map(({ id }) => id);
  assert.deepEqual([named.includes('pat'), named.includes('ira')], [true, false]);
  const ofApp = filterPlan(makeDecidedPlan(), { projects: ['app'] }, TODAY).plan;
  assert.deepEqual(
    ofApp.dismissed?.map(({ id }) => id),
    ['overdue:AC-2'],
  );
});

/** Dana's task on the site, their time off decided by Pat and their card changed by Kim, whose own card Lee changed. */
function makeChangedPlan(): GanttPlan {
  const people = [
    makePerson({ card: makeCardBy('kim') }),
    makePerson({ id: 'kim', norm: 30, card: makeCardBy('lee') }),
    ...['pat', 'lee'].map((id) => makePerson({ id })),
  ];
  const timeOff = [makeTimeOff({ log: [makeLogged('timeOff.approve', 'pat')] })];
  return makePlan({ people, timeOff, items: [makeWork(), makeWork({ key: 'AC-2', assignee: 'kim' })] });
}

test('whoever changed a kept time off or card is named without their own card, so that nobody it names is missing', () => {
  const whole = makeChangedPlan();
  const asked = [{ people: ['dana'] }, { task: 'AC-1' }].map((filter) => filterPlan(whole, filter, TODAY).plan);
  const kept = [whole.people[0], makePerson({ id: 'kim', norm: 30 }), makePerson({ id: 'pat' })];
  assert.deepEqual(
    asked.map(({ people, timeOff }) => [people, timeOff]),
    Array(2).fill([kept, whole.timeOff]),
  );
  assert.deepEqual(filterPlan(whole, { task: 'AC-2' }, TODAY).plan.people, [
    whole.people[1],
    makePerson({ id: 'lee' }),
  ]);
});

test('whoever changed a kept receivable off the chart is named', () => {
  const lost = makeUnplaced({ log: [makeLogged('receipt.add', 'pat')] });
  const plan = makePlan({ people: [makePerson(), makePerson({ id: 'pat' })], unplaced: [lost] });
  assert.deepEqual(filterPlan(plan, { to: '2027-12-31' }, TODAY).plan.people, [makePerson({ id: 'pat' })]);
});

test('a plan nobody decided about gets no decisions from a filter', () => {
  const { plan } = filterPlan(makeWholePlan(), { projects: ['site'] }, TODAY);
  assert.deepEqual(
    ['checks', 'dismissed', 'marks'].filter((part) => part in plan),
    [],
  );
});
