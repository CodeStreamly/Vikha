// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every problem of a plan of Thursday 3 Dec 2026, joined, and the kinds that look across its tasks: value, load, charter.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { CheckDecision } from '../src/decisions.ts';
import { taskPlacesOf } from '../src/taskPlaces.ts';
import type { GanttItem, GanttPlan } from '../src/plan.ts';
import type { GanttProject } from '../src/project.ts';
import type { Problem, ProblemRule } from '../src/problem.ts';
import type { ProblemSettings } from '../src/problemSettings.ts';
import { problemsOf } from '../src/problems.ts';
import {
  makeBuilding,
  makeCheck,
  makeFinance,
  makePayment,
  makePerson,
  makePlan,
  makeProblem,
  makeProblemSettings,
  makeWork,
  makeWorklog,
} from './plans.ts';

/** The site, or another project. */
function makeProject(over: Partial<GanttProject> = {}): GanttProject {
  return { id: 'site', name: 'Site', priority: 1, team: [], ...over };
}

/** The problems of this rule on this plan. */
function told(rule: ProblemRule, plan: Partial<GanttPlan>, settings: Partial<ProblemSettings> = {}): Problem[] {
  return problemsOf(makePlan(plan), makeProblemSettings(settings)).filter((problem) => problem.rule === rule);
}

/** The rules broken on this plan, by these settings. */
function rulesOf(plan: Partial<GanttPlan>, settings: Partial<ProblemSettings> = {}): string[] {
  return problemsOf(makePlan(plan), makeProblemSettings(settings)).map(({ rule }) => rule);
}

/** Milestone «Launch», in progress. */
function makeLaunch(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', due: '2026-12-18', estimate: null, ...over });
}

/** The same work before its first day: nothing planned yet. */
function makeAhead(): GanttItem {
  return makeBuilding({ start: '2026-12-07' });
}

/** The figures of a milestone's value as a problem tells them. */
function makeFigures(over: Problem['args']): Problem['args'] {
  return { ms: 'Launch', spi: null, cpi: null, ev: 8, pv: 0, ac: 0, basis: 'hours', ...over };
}

/** The problem of the milestone's value, said with this sentence. */
function makeLow(msg: string, figures: Problem['args']): Problem {
  return makeProblem('lowEvm', { id: `lowEvm:AC-9:${msg}`, key: 'AC-9', msg, args: makeFigures(figures) });
}

test('AC3: a milestone behind its plan, over its hours or both is one lowEvm, told with its figures', () => {
  const worklogs = [makeWorklog({ hours: 10 })];
  assert.deepEqual(
    [
      told('lowEvm', { items: [makeLaunch(), makeBuilding()] }),
      told('lowEvm', { items: [makeLaunch(), makeAhead()], worklogs }),
      told('lowEvm', { items: [makeLaunch(), makeBuilding()], worklogs }),
    ],
    [
      [makeLow('lowSpi', { pv: 16, spi: 0.5 })],
      [makeLow('lowCpi', { ac: 10, cpi: 0.8 })],
      [makeLow('lowEvm', { pv: 16, spi: 0.5, ac: 10, cpi: 0.8 })],
    ],
  );
});

test('a milestone is judged from eight hours planned or spent, and is fine at nine tenths of its plan', () => {
  const ended = { start: '2026-11-30', due: '2026-12-02' };
  const atLimit = [
    makeBuilding({ ...ended, estimate: 8.75, cat: 'done', closed: '2026-12-02' }),
    makeBuilding({ ...ended, key: 'AC-2', estimate: 1.25 }),
  ];
  const counts = [[makeBuilding({ estimate: 20 })], [makeBuilding({ estimate: 19 })], atLimit].map(
    (work) => told('lowEvm', { items: [makeLaunch(), ...work] }).length,
  );
  const spent = [8, 7.9].map((hours) => {
    const items = [makeLaunch(), { ...makeAhead(), estimate: 20 }];
    return told('lowEvm', { items, worklogs: [makeWorklog({ hours })] }).length;
  });
  assert.deepEqual(
    [counts, spent],
    [
      [1, 0, 0],
      [1, 0],
    ],
  );
});

test('a milestone done, one without end, a task, and one with nothing estimated have no value to be low', () => {
  const milestones = [makeLaunch({ cat: 'done' }), makeLaunch({ loe: true }), makeLaunch({ type: 'task' })];
  const counts = milestones.map((milestone) => told('lowEvm', { items: [milestone, makeBuilding()] }).length);
  assert.deepEqual([counts, told('lowEvm', { items: [makeLaunch()] })], [[0, 0, 0], []]);
});

test('a milestone of a project without end is never behind its plan, and still over its hours', () => {
  const [worklogs, ongoing] = [[makeWorklog({ hours: 10 })], new Set(['site'])];
  assert.deepEqual(
    [
      told('lowEvm', { items: [makeLaunch(), makeBuilding()] }, { ongoing }),
      told('lowEvm', { items: [makeLaunch(), makeBuilding()], worklogs }, { ongoing }),
    ],
    [[], [makeLow('lowCpi', { pv: 16, ac: 10, cpi: 0.8 })]],
  );
});

test('AC3: a week over a person’s norm is overNorm, of the person and the Monday', () => {
  const args = { planned: 50, week: '2026-12-07', norm: 40 };
  assert.deepEqual(told('overNorm', { people: [makePerson()], items: [makeWork({ estimate: 50 })] }), [
    { id: 'overNorm:dana:20794', rule: 'overNorm', msg: 'overNorm', person: 'dana', monday: 20794, args },
  ]);
});

/** The hours of each week over the norm told of Dana on this plan, somebody free beside her. */
function weeksOver(plan: Partial<GanttPlan>): unknown[] {
  const people = [makePerson({ id: 'pat' }), makePerson()];
  return told('overNorm', { people, ...plan }).map(({ args }) => args['planned']);
}

/** Dana's work of one week in two projects: this many hours at the site, and in the app. */
function makeShared(site: number, app: number): GanttItem[] {
  return [makeWork({ estimate: site }), makeWork({ key: 'AC-2', project: 'app', estimate: app })];
}

/** The check of the weekly norm switched off for the site, or with this changed. */
function makeNormOff(over: Partial<CheckDecision> = {}): CheckDecision {
  return makeCheck({ rule: 'overNorm', project: 'site', ...over });
}

test('a week over the norm is judged without the hours of a project the check is off for, and told with them', () => {
  const off = [makeNormOff()];
  assert.deepEqual(
    [weeksOver({ items: makeShared(30, 30), checks: off }), weeksOver({ items: makeShared(30, 50), checks: off })],
    [[], [80]],
  );
});

test('of two over the norm in one week, the check being off for a project, only the one over it elsewhere is told', () => {
  const [people, patAtApp] = [
    [makePerson(), makePerson({ id: 'pat' })],
    makeWork({ key: 'AC-2', project: 'app', assignee: 'pat', estimate: 50 }),
  ];
  const plan = { people, items: [makeWork({ estimate: 50 }), patAtApp], checks: [makeNormOff()] };
  assert.deepEqual(
    told('overNorm', plan).map(({ person }) => person),
    ['pat'],
  );
});

test('the check of the norm off elsewhere, on again, of another rule or for the workspace leaves the week as it is', () => {
  const nowhere = { ...makeWork({ key: 'AC-3', project: null }), estimate: 60 };
  const decided = [
    [makeNormOff({ project: 'shop' })],
    [makeNormOff(), makeNormOff({ on: true })],
    [makeNormOff({ rule: 'overdue' })],
  ];
  assert.deepEqual(
    [
      decided.map((checks) => weeksOver({ items: makeShared(30, 30), checks })),
      weeksOver({ items: [nowhere], checks: [makeNormOff({ project: null })] }),
    ],
    [[[60], [60], [60]], [60]],
  );
});

test('the hours logged on a project the check of the norm is off for go too; those of a task not here stay', () => {
  const items = makeShared(10, 10);
  const logged = ['AC-1', 'GONE-1'].map((key) => [
    makeWorklog({ key, hours: 30 }),
    makeWorklog({ key: 'AC-2', hours: 30 }),
  ]);
  assert.deepEqual(
    logged.map((worklogs) => weeksOver({ items, worklogs, checks: [makeNormOff()] })),
    [[], [60]],
  );
});

test('hours logged on a task not here go with the project it stands on, while the check of the norm is off for that', () => {
  const plan = {
    items: makeShared(0, 30),
    worklogs: [makeWorklog({ hours: 30 }), makeWorklog({ key: 'AC-2', hours: 30 })],
  };
  const sent = { ...plan, people: [makePerson()], items: plan.items.slice(1), checks: [makeNormOff()] };
  const standing = ['site', 'app', null].map((project) => ({ places: taskPlacesOf([makeWork({ project })]) }));
  assert.deepEqual(
    standing.map((settings) => told('overNorm', sent, settings).length),
    [0, 1, 1],
  );
});

test('work estimated by its sub-tasks is not counted whole once the check of the norm is off for their project', () => {
  const items = [
    makeWork({ key: 'AC-3', project: 'app', estimate: 50 }),
    makeWork({ type: 'subtask', parent: 'AC-3', estimate: 10 }),
    makeWork({ key: 'AC-2', project: 'app', estimate: 35 }),
  ];
  assert.deepEqual([weeksOver({ items }), weeksOver({ items, checks: [makeNormOff()] })], [[45], []]);
});

test('AC3: a project whose work has begun with no charter, on a plan that keeps them, is charterMissing', () => {
  const project = { charter: 'site', project: 'site', args: { name: 'Site' } };
  assert.deepEqual(told('charterMissing', { projects: [makeProject()], items: [makeWork()], charters: [] }), [
    { id: 'charterMissing:site', rule: 'charterMissing', msg: 'charterMissing', ...project },
  ]);
});

test('nothing is said of charters while the plan holds none to say it by', () => {
  assert.deepEqual(told('charterMissing', { projects: [makeProject()], items: [makeWork()] }), []);
});

test('a charter in draft or another project’s is still missing; one approved, closing or closed is not', () => {
  const plan = { projects: [makeProject()], items: [makeWork()] };
  const charters = [
    ...(['draft', 'approved', 'closing', 'closed'] as const).map((state) => ({ project: 'site', state })),
    { project: 'app', state: 'approved' as const },
  ];
  const counts = charters.map((charter) => told('charterMissing', { ...plan, charters: [charter] }).length);
  assert.deepEqual(counts, [1, 0, 0, 0, 1]);
});

test('a project without end needs no charter', () => {
  const plan = { projects: [makeProject()], items: [makeWork()], charters: [] };
  assert.deepEqual(told('charterMissing', plan, { ongoing: new Set(['site']) }), []);
});

test('a project of work not begun, of a milestone alone, or of nothing needs no charter', () => {
  const items = [makeWork({ cat: 'todo' }), makeLaunch(), makeWork({ key: 'AC-2', project: 'app' })];
  const projects = [makeProject(), makeProject({ id: 'empty' })];
  assert.deepEqual(told('charterMissing', { projects, items, charters: [] }), []);
});

test('the problems of every kind come in one list', () => {
  const items = [
    makeWork({ start: null, due: '2026-12-01', estimate: 50 }),
    makeWork({ key: 'AC-2', type: 'subtask', estimate: null }),
    makeWork({ key: 'AC-3', created: '2026-11-20', estimate: 50 }),
  ];
  const payments = [makePayment({ dueByContract: '2026-12-01' })];
  const people = [makePerson()];
  const kept = { projects: [makeProject()], charters: [] };
  assert.deepEqual(rulesOf({ items, payments, people, finance: makeFinance(), ...kept }), [
    'overdue',
    'noEstimate',
    'duplicate',
    'overNorm',
    'payUnconfirmed',
    'charterMissing',
  ]);
});

test('a canceled task and an invoice task have no problem of their own', () => {
  const late = { start: null, due: '2026-12-01' };
  const items = [makeWork({ ...late, status: 'Canceled' }), makeWork({ ...late, key: 'AC-2', invoice: true })];
  assert.deepEqual(rulesOf({ items }), []);
});

test('the problems of a project switched off go; those of another, of none and of a person’s week stay', () => {
  const late = { start: null, due: '2026-12-01' };
  const items = [
    makeWork(late),
    makeWork({ ...late, key: 'AC-2', project: null }),
    makeWork({ key: 'AC-3', estimate: 50 }),
  ];
  const plan = { items, people: [makePerson()], projects: [makeProject()], charters: [] };
  assert.deepEqual(
    [rulesOf(plan, { hiddenProjects: ['site'] }), rulesOf(plan, { hiddenProjects: ['app'] })],
    [
      ['overdue', 'overNorm'],
      ['overdue', 'overdue', 'overNorm', 'charterMissing'],
    ],
  );
});

test('a project with no milestone and nothing left to do goes too, once Settings hides such', () => {
  const done = makeWork({ cat: 'done', status: 'Done', closed: '2026-12-01' });
  const projects = [makeProject()];
  const counts = [
    [done],
    [done, makeLaunch({ loe: true })],
    [done, makeWork({ key: 'AC-2', project: 'app' })],
    [done, makeLaunch({ cat: 'done' })],
    [done, makeWork({ key: 'AC-2' })],
  ].map((items) => rulesOf({ items, projects, charters: [] }, { isEmptyHidden: true }));
  const shown = ['charterMissing'];
  assert.deepEqual([counts, rulesOf({ items: [done], projects, charters: [] })], [[[], [], [], shown, shown], shown]);
});
