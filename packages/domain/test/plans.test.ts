// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `plans.ts`: their defaults written out, a fresh object on every call, an override that changes only
 * its field, and the rules read what they make.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { loadOf } from '../src/load.ts';
import { expectedDue } from '../src/paymentDue.ts';
import { filterPlan } from '../src/planFilter.ts';
import { taskPlacesOf } from '../src/taskPlaces.ts';
import { problemsOf } from '../src/problems.ts';
import {
  makeCost,
  makeBuilding,
  makeFinance,
  makeLoadRules,
  makeLogged,
  makeMoved,
  makePayment,
  makePerson,
  makePlan,
  makeProblem,
  makeProblemSettings,
  makeTimeOff,
  makeUnplaced,
  makeWork,
  makeWorklog,
} from './plans.ts';

test('the milestone’s work is 40 hours over ten working days, in progress', () => {
  const { epic, start, due, estimate, cat } = makeBuilding();
  assert.deepEqual(
    [epic, start, due, estimate, cat, makeBuilding({ epic: null }).epic, makeBuilding() === makeBuilding()],
    ['AC-9', '2026-11-30', '2026-12-11', 40, 'progress', null, false],
  );
});

test('the plan is of Thursday 3 Dec 2026 with nothing in it, fresh on every call', () => {
  const plan = makePlan();
  assert.deepEqual(
    [
      [plan.today, plan.asOf, plan.historyStart, plan.taskUrlBase],
      [plan.people, plan.timeOff, plan.projects],
    ],
    [
      ['2026-12-03', '2026-12-03T09:00', '2026-01-01', ''],
      [[], [], []],
    ],
  );
  assert.deepEqual(
    [plan.items, plan.worklogs, makePlan() === makePlan(), makePlan({ today: '2026-12-04' }).today],
    [[], [], false, '2026-12-04'],
  );
});

test('the work is Dana’s open 10-hour task of 7 to 11 Dec 2026, read by the load as ten hours that week', () => {
  const work = makeWork();
  assert.deepEqual(
    [work.key, work.type, work.project, work.parent, work.epic, work.start, work.due, work.status, work.cat],
    ['AC-1', 'task', 'site', null, null, '2026-12-07', '2026-12-11', 'In Progress', 'progress'],
  );
  assert.deepEqual(
    [work.assignee, work.estimate, work.spent, work.closed, makeWork({ due: null }).due],
    ['dana', 10, null, null, null],
  );
  const week = loadOf(makePlan({ items: [work] }), makeLoadRules())(makePerson())('2026-12-07');
  assert.deepEqual([week.planned, makeWork() === makeWork()], [10, false]);
});

test('Dana works 40 hours a week, is off on 9 Dec 2026 and logged two hours on 1 Dec, under the default rules', () => {
  assert.deepEqual(
    [makePerson(), makeTimeOff(), makeWorklog(), makeLoadRules(), makePerson({ norm: 32 }).norm],
    [
      { id: 'dana', name: 'Dana', short: 'D', norm: 40 },
      { person: 'dana', from: '2026-12-09', to: '2026-12-09', note: 'Holiday', hours: null },
      { person: 'dana', date: '2026-12-01', hours: 2, key: 'AC-1' },
      { loadUnder: 70, loadOver: 100, horizonWeeks: 6, hoursMonth: new Map<string, number>(), hiddenPeople: [] },
      32,
    ],
  );
});

test('the problems’ settings are the defaults, fresh on every call', () => {
  const settings = makeProblemSettings();
  assert.deepEqual(
    [settings, settings === makeProblemSettings(), makeProblemSettings({ blockedLimit: 5 }).blockedLimit],
    [
      {
        ...{ blockedLimit: 3, soonDays: 14, load: makeLoadRules() },
        ...{ hiddenProjects: [], isEmptyHidden: false, ongoing: new Set() },
      },
      false,
      5,
    ],
  );
  assert.deepEqual(problemsOf(makePlan(), settings), []);
});

test('the problem is of the site’s first task and tells nothing more; the finance reports in euros', () => {
  const problem = makeProblem('overdue');
  assert.deepEqual(
    [Object.values(problem), problem === makeProblem('overdue'), makeProblem('overdue', { project: 'app' }).project],
    [['overdue:AC-1', 'overdue', 'overdue', 'AC-1', 'site', {}], false, 'app'],
  );
  assert.deepEqual(
    [makeFinance(), makeFinance() === makeFinance(), makeFinance({ paidShare: 1 }).paidShare],
    [{ reporting: 'EUR', rates: {}, paidShare: 0.95 }, false, 1],
  );
});

test('the payment is 1,000 EUR of milestone AC-9 by contract on 15 Dec 2026, terms 10 days, none invoiced', () => {
  const payment = makePayment();
  assert.deepEqual(
    [
      payment.id,
      payment.epic,
      payment.amount,
      payment.currency,
      payment.dueByContract,
      payment.termsDays,
      payment.invoices,
    ],
    ['P-1', 'AC-9', 1000, 'EUR', '2026-12-15', 10, []],
  );
  assert.deepEqual([expectedDue([], payment).day, makePayment({ termsDays: 0 }).termsDays], ['2026-12-15', 0]);
});

test('the procurement is the site’s monthly design tool since 1 Dec 2026, a change of it made on 3 Dec, a due day moved on 1 Dec', () => {
  const cost = makeCost();
  assert.deepEqual(
    [
      [cost.id, cost.project, cost.amount, cost.currency, cost.billing, cost.from, cost.to, cost.owner, cost.log],
      makeCost({ owner: 'dana' }).owner,
      makeLogged('cost.add', 'dana'),
      makeMoved('dana'),
    ],
    [
      ['C-1', 'site', 50, 'USD', 'month', '2026-12-01', null, null, []],
      'dana',
      { at: '2026-12-03T10:00', by: 'dana', action: 'cost.add', summary: '', comment: '' },
      { field: 'due', from: null, to: '2026-12-11', by: 'dana', at: '2026-12-01' },
    ],
  );
});

test('the receivable is due by contract on 15 Dec 2026, of no project of the plan', () => {
  const unplaced = makeUnplaced();
  assert.deepEqual(
    [
      [unplaced.id, unplaced.amount, unplaced.dueByContract, unplaced.received, unplaced.reason],
      makeUnplaced({ dueByContract: null }).dueByContract,
    ],
    [['P-9', 1000, '2026-12-15', [], 'noProject'], null],
  );
  const plan = makePlan({ costs: [makeCost()], unplaced: [unplaced] });
  const { leftOut } = filterPlan(plan, { projects: ['site'] }, { today: plan.today, places: taskPlacesOf([]) });
  assert.deepEqual(leftOut, { items: 0, unplaced: 1, costs: 0 });
});
