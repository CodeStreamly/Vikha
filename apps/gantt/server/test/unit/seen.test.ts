// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan a person may see: every part of it for one who sees all projects and every area, only their projects'
 * items, hours, payments and procurements for one limited to some, no money at all without the money area, and no
 * time off without the time off area; as the design system's `GanttAccess.apply` narrows it, and the hours of an item
 * not seen go with it.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type GanttCost, type GanttPayment, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { buildPlan } from '../../src/domain/plan.ts';
import { builtSeen, isProjectReached, planSeen } from '../../src/domain/seen.ts';
import { makeViewer } from '../planning.ts';
import { sources } from '../support.ts';

/** A payment of this project. */
function makePayment(id: string, project: string): GanttPayment {
  const terms = { amount: 1000, currency: 'USD', dueByContract: '2026-12-01', termsDays: 0 };
  return { id, project, title: id, epic: null, task: null, invoices: [], received: [], ...terms };
}

/** A procurement of this project, or of none. */
function makeCost(id: string, project: string | null): GanttCost {
  const terms = { amount: 50, currency: 'USD', billing: 'month' as const, from: '2026-01-01', to: null };
  return {
    id,
    kind: 'tool',
    title: id,
    vendor: 'Acme',
    project,
    seats: null,
    owner: null,
    note: '',
    log: [],
    ...terms,
  };
}

/** The fixtures' plan over two projects, the site and the app, with an item, hours, a payment and a cost in each. */
function makeSeenPlan(): GanttPlan {
  const plan = buildPlan(sources());
  const [first, second, third] = plan.items;
  const items = [
    ...(first === undefined ? [] : [{ ...first, key: 'AC-1', project: 'site' }]),
    ...(second === undefined ? [] : [{ ...second, key: 'AC-2', project: 'app' }]),
    ...(third === undefined ? [] : [{ ...third, key: 'AC-3', project: null }]),
  ];
  const projects = [
    { id: 'site', name: 'Site', priority: 1, team: [] },
    { id: 'app', name: 'App', priority: 2, team: [] },
  ];
  const worklogs = ['AC-1', 'AC-2', 'AC-3'].map((key) => ({ person: 'dev-1', date: '2026-12-01', hours: 2, key }));
  const unplaced = [{ id: 'p-9', label: 'P-9', title: 'Lost', amount: 5, currency: 'USD', dueByContract: null }];
  return {
    ...plan,
    projects,
    items,
    worklogs,
    paymentsAsOf: '2026-12-01',
    payments: [makePayment('p-1', 'site'), makePayment('p-2', 'app')],
    unplaced: unplaced.map((payment) => ({ ...payment, received: [], reason: 'noProject' as const })),
    finance: { reporting: 'USD', rates: { USD: 1 }, paidShare: 1 },
    costs: [makeCost('c-1', 'site'), makeCost('c-2', 'app'), makeCost('c-3', null)],
  };
}

/** Rights of this role with the projects limited and areas changed. */
function makeAccess(over: Partial<Access> = {}, areas: Partial<Access['areas']> = {}): Access {
  const template = ROLE_TEMPLATES.manager;
  return { ...template, ...over, areas: { ...template.areas, ...areas } };
}

/** What of the plan is seen: the ids of each part, and whether its money parts are there. */
function partsOf(plan: GanttPlan): unknown[] {
  return [
    plan.projects.map((project) => project.id),
    plan.items.map((item) => item.key),
    plan.worklogs.map((worklog) => worklog.key),
    plan.payments?.map((payment) => payment.id),
    plan.costs?.map((cost) => cost.id),
    plan.unplaced?.map((payment) => payment.id),
    [plan.finance?.reporting, plan.paymentsAsOf, plan.timeOff.length],
  ];
}

test('one who sees all projects and every area sees the whole plan', () => {
  assert.deepEqual(partsOf(planSeen(makeSeenPlan(), makeViewer(makeAccess()))), [
    ['site', 'app'],
    ['AC-1', 'AC-2', 'AC-3'],
    ['AC-1', 'AC-2', 'AC-3'],
    ['p-1', 'p-2'],
    ['c-1', 'c-2', 'c-3'],
    ['p-9'],
    ['USD', '2026-12-01', 1],
  ]);
});

test('one limited to the site sees its items, hours and payments, the costs of no project, and nothing unplaced', () => {
  assert.deepEqual(partsOf(planSeen(makeSeenPlan(), makeViewer(makeAccess({ projects: ['site'] })))), [
    ['site'],
    ['AC-1'],
    ['AC-1'],
    ['p-1'],
    ['c-1', 'c-3'],
    [],
    ['USD', undefined, 1],
  ]);
});

test('without the money area no payment, cost, rate or unplaced receivable leaves; without time off, no day away', () => {
  assert.deepEqual(partsOf(planSeen(makeSeenPlan(), makeViewer(makeAccess({}, { money: 'none', timeOff: 'none' })))), [
    ['site', 'app'],
    ['AC-1', 'AC-2', 'AC-3'],
    ['AC-1', 'AC-2', 'AC-3'],
    undefined,
    undefined,
    undefined,
    [undefined, undefined, 0],
  ]);
});

test('a client given no project sees none of them, and no money', () => {
  assert.deepEqual(partsOf(planSeen(makeSeenPlan(), makeViewer(ROLE_TEMPLATES.client))), [
    [],
    [],
    [],
    undefined,
    undefined,
    undefined,
    [undefined, undefined, 0],
  ]);
});

test('a plan with no money yet, narrowed to the site, still has none', () => {
  const plan = planSeen(makeSeenPlan(), makeViewer(makeAccess({}, { money: 'none' })));
  assert.deepEqual(partsOf(planSeen(plan, makeViewer(makeAccess({ projects: ['site'] })))), [
    ['site'],
    ['AC-1'],
    ['AC-1'],
    undefined,
    undefined,
    undefined,
    [undefined, undefined, 1],
  ]);
});

test('the notes about payments go only with the money of every project; one about priorities always', () => {
  const built = { plan: makeSeenPlan(), notes: ['Payments: p-9: no date', 'Priorities not read: down'] };
  const notesOf = (access: Access): readonly string[] => builtSeen(built, makeViewer(access)).notes;
  assert.deepEqual(
    [
      notesOf(makeAccess()),
      notesOf(makeAccess({ projects: ['site'] })),
      notesOf(makeAccess({}, { money: 'none' })),
      builtSeen(built, makeViewer(makeAccess({ projects: ['site'] }))).plan.items.map((item) => item.key),
    ],
    [built.notes, ['Priorities not read: down'], ['Priorities not read: down'], ['AC-1']],
  );
});

test('a note about time off goes only to one who may see time off', () => {
  const built = { plan: makeSeenPlan(), notes: ['Time off calendar not read: down', 'Priorities not read: down'] };
  assert.deepEqual(
    [makeAccess(), makeAccess({}, { timeOff: 'none' })].map((access) => builtSeen(built, makeViewer(access)).notes),
    [built.notes, ['Priorities not read: down']],
  );
});

test('a note that a tracker’s project is not shown goes only to one who sees every project', () => {
  const built = { plan: makeSeenPlan(), notes: ['Tracker project not shown: ACME', 'Priorities not read: down'] };
  assert.deepEqual(
    [makeAccess({}, { money: 'none' }), makeAccess({ projects: ['site'] })].map(
      (access) => builtSeen(built, makeViewer(access)).notes,
    ),
    [built.notes, ['Priorities not read: down']],
  );
});

test('a record is reached by one who sees its project, or every project; one of no project only by the latter', () => {
  const cases = [
    ['all', 'site'],
    ['all', null],
    [['site'], 'site'],
    [['site'], 'other'],
    [['site'], null],
    [[], 'site'],
  ] as const;
  assert.deepEqual(
    cases.map(([projects, project]) => isProjectReached(projects, project)),
    [true, true, true, false, false, false],
  );
});
