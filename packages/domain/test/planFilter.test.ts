// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A filtered plan's records: which tasks, payments and procurements each filter keeps, the period's edges, a record
 * with no dates, a parent beside its children, overdue on the day itself and after, by its milestone's day too, and the
 * filters together.
 *
 * @remarks
 * The filters are asked on Thursday 3 Dec 2026, the plan's own day.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttCost } from '../src/cost.ts';
import type { GanttItem } from '../src/plan.ts';
import { filterPlan, isFiltering, type PlanFilter } from '../src/planFilter.ts';
import { taskPlacesOf } from '../src/taskPlaces.ts';
import { makeCost, makePayDay, makePayment, makePlan, makeUnplaced, makeWork } from './plans.ts';

/** The day the filters are asked. */
const TODAY = '2026-12-03';

/** That day, every task hours were logged on being on the plan. */
const ASKED = { today: TODAY, places: taskPlacesOf([]) };

/** Whether the filter keeps a task of these fields. */
function isTaskKept(filter: PlanFilter, over: Partial<GanttItem> = {}): boolean {
  return filterPlan(makePlan({ items: [makeWork(over)] }), filter, ASKED).plan.items.length === 1;
}

/** Whether the filter keeps a procurement of these fields. */
function isCostKept(filter: PlanFilter, over: Partial<GanttCost> = {}): boolean {
  return filterPlan(makePlan({ costs: [makeCost(over)] }), filter, ASKED).plan.costs?.length === 1;
}

/** Each named case with whether it was kept. */
type Cases = readonly (readonly [string, PlanFilter, Partial<GanttItem>, boolean])[];

/** The task runs from 7 to 11 Dec unless a case says otherwise. */
const TASK_CASES: Cases = [
  ['a period that ends on its first day', { from: '2026-12-01', to: '2026-12-07' }, {}, true],
  ['a period that ends the day before it starts', { from: '2026-12-01', to: '2026-12-06' }, {}, false],
  ['a period that starts on its due day', { from: '2026-12-11', to: '2026-12-31' }, {}, true],
  ['a period that starts the day after its due day', { from: '2026-12-12', to: '2026-12-31' }, {}, false],
  ['a period inside it', { from: '2026-12-08', to: '2026-12-09' }, {}, true],
  ['a period with no end', { from: '2026-12-11' }, {}, true],
  ['a period with no end, begun after it', { from: '2026-12-12' }, {}, false],
  ['a period with no start', { to: '2026-12-07' }, {}, true],
  ['a period with no start, over before it', { to: '2026-12-06' }, {}, false],
  ['a period, with no dates', { from: '2026-01-01', to: '2027-12-31' }, { start: null, due: null }, false],
  ['a period of its only day, its start', { from: '2026-12-07', to: '2026-12-07' }, { due: null }, true],
  ['a period after its only day, its start', { from: '2026-12-08' }, { due: null }, false],
  ['a period of its only day, its due day', { from: '2026-12-11', to: '2026-12-11' }, { start: null }, true],
  ['a period of its due day, set before its start', { to: '2026-12-02' }, { due: '2026-12-01' }, true],
  ['overdue, due yesterday', { overdue: true }, { due: '2026-12-02' }, true],
  ['overdue, due today', { overdue: true }, { due: '2026-12-03' }, false],
  ['overdue, done', { overdue: true }, { due: '2026-12-02', cat: 'done' }, false],
  ['overdue, with no due day', { overdue: true }, { due: null }, false],
  ['overdue, a sub-task', { overdue: true }, { due: '2026-12-02', type: 'subtask' }, false],
  ['overdue, canceled', { overdue: true }, { due: '2026-12-02', status: 'Canceled' }, false],
  ['overdue, ongoing work', { overdue: true }, { due: '2026-12-02', loe: true }, false],
  ['overdue not asked for', { overdue: false }, {}, true],
  ['due before the day after its due day', { dueBefore: '2026-12-12' }, {}, true],
  ['due before its due day', { dueBefore: '2026-12-11' }, {}, false],
  ['due before a day, done', { dueBefore: '2026-12-12' }, { cat: 'done' }, true],
  ['due before a day, with no due day', { dueBefore: '2026-12-12' }, { due: null }, false],
  ['its project among others', { projects: ['app', 'site'] }, {}, true],
  ['its project, with no dates and no period asked', { projects: ['site'] }, { start: null, due: null }, true],
  ['another project', { projects: ['app'] }, {}, false],
  ['a project, being of none', { projects: ['site'] }, { project: null }, false],
  ['no project known', { projects: [] }, {}, false],
  ['its assignee among others', { people: ['omar', 'dana'] }, {}, true],
  ['another person', { people: ['omar'] }, {}, false],
  ['a person, assigned to nobody', { people: ['dana'] }, { assignee: null }, false],
  ['its key', { task: 'AC-1' }, {}, true],
  ['another key', { task: 'AC-2' }, {}, false],
  ['its status among others', { statuses: ['Blocked', 'In Progress'] }, {}, true],
  ['another status', { statuses: ['Blocked'] }, {}, false],
  ['its project and another person', { projects: ['site'], people: ['omar'] }, {}, false],
  ['its person and a period it is not in', { people: ['dana'], to: '2026-12-06' }, {}, false],
  ['its status and overdue, which it is not', { statuses: ['In Progress'], overdue: true }, {}, false],
];

for (const [name, filter, over, isKept] of TASK_CASES) {
  test(`a task asked for by ${name} is ${isKept ? 'kept' : 'left out'}`, () => {
    assert.equal(isTaskKept(filter, over), isKept);
  });
}

test('overdue keeps a task with no due day past its milestone’s, though the milestone itself is not asked for', () => {
  const [past, ahead] = [{ due: '2026-12-02' }, { key: 'AC-8', due: '2026-12-03' }].map((over) =>
    makeWork({ key: 'AC-9', type: 'epic', assignee: null, ...over }),
  );
  assert.ok(past !== undefined && ahead !== undefined);
  const dayless = [
    makeWork({ epic: 'AC-9', due: null }),
    makeWork({ key: 'AC-2', epic: 'AC-8', due: null }),
    makeWork({ key: 'AC-3', epic: 'AC-9', due: null, type: 'subtask' }),
  ];
  const plan = makePlan({ items: [past, ahead, ...dayless] });
  const kept = [{ overdue: true }, { overdue: true, people: ['dana'] }].map((filter) =>
    filterPlan(plan, filter, ASKED).plan.items.map(({ key }) => key),
  );
  assert.deepEqual(kept, [['AC-9', 'AC-1'], ['AC-1']]);
});

test('a parent does not come with its children, nor a child with its parent; the child still names it', () => {
  const [parent, child] = [
    makeWork({ key: 'AC-9', type: 'epic', assignee: 'omar' }),
    makeWork({ parent: 'AC-9', epic: 'AC-9' }),
  ];
  const plan = makePlan({ items: [parent, child] });
  assert.deepEqual(
    [filterPlan(plan, { people: ['dana'] }, ASKED), filterPlan(plan, { task: 'AC-9' }, ASKED)].map((filtered) =>
      filtered.plan.items.map(({ key, epic }) => [key, epic]),
    ),
    [[['AC-1', 'AC-9']], [['AC-9', null]]],
  );
});

test('a payment is in a period on the day it is expected and each day money came, not by its contract day', () => {
  const milestone = makeWork({ key: 'AC-9', type: 'epic', due: '2026-12-11' });
  const payment = makePayment({ received: [{ date: '2026-11-05', amount: 10 }] });
  const plan = makePlan({ items: [milestone], payments: [payment] });
  const kept = (from: string, to = from): number | undefined =>
    filterPlan(plan, { from, to }, ASKED).plan.payments?.length;
  assert.deepEqual(
    [kept('2026-12-21'), kept('2026-11-05'), kept('2026-12-15'), kept('2026-11-06', '2026-12-20')],
    [1, 1, 0, 0],
  );
});

test('a payment with no agreed day is of its own project, and one of no project is of none', () => {
  const unplaced = [makeUnplaced({ id: 'P-1', reason: 'noDate', project: 'site' }), makeUnplaced({ id: 'P-2' })];
  const kept = (projects: string[]): string[] | undefined =>
    filterPlan(makePlan({ unplaced }), { projects }, ASKED).plan.unplaced?.map(({ id }) => id);
  assert.deepEqual([kept(['site']), kept(['app'])], [['P-1'], []]);
});

test('a payment told only by its day is kept by its project, with that project, and by the day it is expected', () => {
  const projects = [{ id: 'site', name: 'Site', priority: 1, team: [] }];
  const plan = makePlan({ projects, payDays: [makePayDay()] });
  const kept = (filter: PlanFilter): unknown[] => {
    const { plan: left, leftOut } = filterPlan(plan, filter, ASKED);
    return [left.payDays?.map(({ id }) => id), left.projects.map(({ id }) => id), leftOut.payDays];
  };
  assert.deepEqual(
    [kept({ from: '2026-12-15', to: '2026-12-15' }), kept({ from: '2026-12-16' }), kept({ projects: ['app'] })],
    [
      [['P-1'], ['site'], 0],
      [[], [], 1],
      [[], [], 1],
    ],
  );
  assert.equal('payDays' in filterPlan(makePlan(), { projects: ['app'] }, ASKED).plan, false);
});

test('a receivable the chart could not place is in a period by its contract and receipts', () => {
  const plan = makePlan({ unplaced: [makeUnplaced({ received: [{ date: '2026-11-05', amount: 10 }] })] });
  const kept = (filter: PlanFilter): number | undefined => filterPlan(plan, filter, ASKED).plan.unplaced?.length;
  assert.deepEqual(
    [
      kept({ from: '2026-12-15', to: '2026-12-15' }),
      kept({ to: '2026-11-05' }),
      kept({ from: '2026-12-16' }),
      kept({ projects: ['site'] }),
      kept({ people: ['dana'] }),
    ],
    [1, 1, 0, 0, 0],
  );
});

test('a procurement paid once is in a period on its day; a repeating one until its last day, or without end', () => {
  const later = { from: '2027-01-01' };
  assert.deepEqual(
    [
      isCostKept(later),
      isCostKept(later, { to: '2026-12-31' }),
      isCostKept(later, { to: '2027-01-01' }),
      isCostKept(later, { billing: 'once' }),
      isCostKept({ from: '2026-12-01', to: '2026-12-01' }, { billing: 'once' }),
      isCostKept({ to: '2026-11-30' }),
    ],
    [true, false, true, false, true, false],
  );
});

test('a procurement is kept by its project and its owner', () => {
  assert.deepEqual(
    [
      isCostKept({ projects: ['site'] }),
      isCostKept({ projects: ['app'] }),
      isCostKept({ people: ['dana'] }, { owner: 'dana' }),
      isCostKept({ people: ['dana'] }),
    ],
    [true, false, true, false],
  );
});

test('what is asked only of a task keeps no payment and no procurement, and a person no payment', () => {
  const plan = makePlan({ items: [makeWork()], payments: [makePayment()], costs: [makeCost({ owner: 'dana' })] });
  const asked: PlanFilter[] = [{ task: 'AC-1' }, { statuses: ['In Progress'] }, { dueBefore: '2027-01-01' }];
  assert.deepEqual(
    [...asked, { people: ['dana'] }].map((filter) => filterPlan(plan, filter, ASKED).leftOut),
    [
      { items: 0, payments: 1, costs: 1 },
      { items: 0, payments: 1, costs: 1 },
      { items: 0, payments: 1, costs: 1 },
      { items: 0, payments: 1, costs: 0 },
    ],
  );
});

test('a filter with nothing in it, or not asking for overdue, asks for the whole plan', () => {
  assert.deepEqual(
    [{}, { overdue: false, task: undefined }, { overdue: true }, { projects: [] }, { to: '2026-12-01' }].map(
      isFiltering,
    ),
    [false, false, true, true, true],
  );
});
