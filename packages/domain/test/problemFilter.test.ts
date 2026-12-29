// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which problems a filter keeps, asked on Thursday 3 Dec 2026: those of what it keeps, and of a week or a project it names.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttPlan } from '../src/plan.ts';
import { filterPlan, type PlanFilter } from '../src/planFilter.ts';
import { keptProblems } from '../src/problemFilter.ts';
import { taskPlacesOf } from '../src/taskPlaces.ts';
import type { Problem } from '../src/problem.ts';
import { makePayment, makePlan, makeProblem, makeWork } from './plans.ts';

/** The day the filters are asked on. */
const TODAY = '2026-12-03';

/** That day, every task hours were logged on being on the plan. */
const ASKED = { today: TODAY, places: taskPlacesOf([]) };

/** The site's task and payment, the payment's invoice task in another project, and the app's task of Omar's. */
function makeBusyPlan(): GanttPlan {
  const items = [
    makeWork(),
    makeWork({ key: 'AC-2', project: 'app', assignee: 'omar', start: null, due: null }),
    makeWork({ key: 'AC-7', project: 'app', assignee: null, start: null, due: null }),
  ];
  return makePlan({ items, payments: [makePayment({ task: 'AC-7' })] });
}

/** A problem of the site's task, of the app's, of the payment, of Dana's week of 7 Dec 2026 and of the site. */
function makeEachProblem(): Problem[] {
  const args = {};
  return [
    makeProblem('dayOff', { id: 'site task' }),
    makeProblem('noEstimate', { id: 'app task', key: 'AC-2', project: 'app' }),
    makeProblem('invoiceDate', { id: 'payment', key: 'AC-7', payment: 'P-1' }),
    { id: 'week', rule: 'overNorm', msg: 'overNorm', person: 'dana', monday: 20794, args },
    { id: 'project', rule: 'charterMissing', msg: 'charterMissing', charter: 'site', project: 'site', args },
  ];
}

/** The ids of the problems this filter keeps. */
function kept(filter: PlanFilter): string[] {
  const { plan } = filterPlan(makeBusyPlan(), filter, ASKED);
  return keptProblems(makeEachProblem(), plan, [filter, TODAY]).map(({ id }) => id);
}

test('a filter that asks for nothing keeps every problem', () => {
  assert.deepEqual(kept({}), ['site task', 'app task', 'payment', 'week', 'project']);
});

test('a project’s problems are its tasks’, its payments’ and its own; a person’s week is of no project', () => {
  assert.deepEqual(
    [kept({ projects: ['site'] }), kept({ projects: ['app'] })],
    [['site task', 'payment', 'project'], ['app task']],
  );
});

test('a person’s problems are their tasks’ and their weeks’', () => {
  assert.deepEqual([kept({ people: ['dana'] }), kept({ people: ['omar'] })], [['site task', 'week'], ['app task']]);
});

test('a filter of tasks keeps the problems of those tasks alone', () => {
  assert.deepEqual([kept({ task: 'AC-1' }), kept({ overdue: true })], [['site task'], []]);
});

test('a period keeps a person’s week that has a day in it, Monday to Sunday, and nothing with no day', () => {
  const periods = [{ from: '2026-12-13' }, { from: '2026-12-14' }, { to: '2026-12-07' }, { to: '2026-12-06' }];
  assert.deepEqual(periods.map(kept), [['payment', 'week'], ['payment'], ['site task', 'week'], []]);
});

test('on a plan that holds no payment, its problem is not kept', () => {
  assert.deepEqual(
    keptProblems([makeProblem('payOverdue', { payment: 'P-1' })], makePlan({ items: [makeWork()] }), [{}, TODAY]),
    [],
  );
});
