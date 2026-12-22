// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan factories of `test/planning.ts`: their defaults written out, a fresh object on every call, and an override
 * that changes only its field; the plan they make is one the plan's events read.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { planEvents } from '../../src/domain/planEvents.ts';
import { makeDayAway, makeEmptyPlan, makeMilestone, makePlanCost, makePlanPayment, makeReading } from '../planning.ts';

test('the empty plan is of 3 Dec 2026 with the site alone, fresh on every call, and holds no event', () => {
  const plan = makeEmptyPlan();
  assert.deepEqual(
    [
      [plan.today, plan.asOf, plan.historyStart, plan.taskUrlBase],
      plan.projects,
      [plan.people, plan.timeOff, plan.items, plan.worklogs, plan.payments, plan.costs],
      makeEmptyPlan() === makeEmptyPlan(),
      makeEmptyPlan({ today: '2026-12-04' }).today,
      planEvents(plan, 'milestone.late', makeReading()),
    ],
    [
      ['2026-12-03', '2026-12-03T19:40', '2026-01-01', ''],
      [{ id: 'site', name: 'Site', priority: 1, team: [] }],
      [[], [], [], [], [], []],
      false,
      '2026-12-04',
      [],
    ],
  );
});

test('the milestone is AC-1, the site’s Launch due 10 Dec 2026 in progress, and an override changes only its field', () => {
  assert.deepEqual(
    [makeMilestone(), makeMilestone() === makeMilestone(), makeMilestone({ due: null }).due],
    [
      {
        ...{ key: 'AC-1', type: 'epic', title: 'Launch', project: 'site', parent: null, epic: null },
        ...{ start: '2026-11-02', due: '2026-12-10', status: 'In Progress', cat: 'progress', assignee: null },
        ...{ estimate: null, spent: null, blocks: [], created: '2026-11-01', closed: null, history: [], labels: [] },
      },
      false,
      null,
    ],
  );
});

test('the payment is P-1, 1,000 EUR due 1 Dec 2026 with nothing received, and an override changes only its field', () => {
  assert.deepEqual(
    [makePlanPayment(), makePlanPayment() === makePlanPayment(), makePlanPayment({ amount: 5 }).amount],
    [
      {
        ...{ id: 'P-1', project: 'site', title: 'Milestone 1', epic: null, task: null, amount: 1000, currency: 'EUR' },
        ...{ dueByContract: '2026-12-01', termsDays: 0, invoices: [], received: [] },
      },
      false,
      5,
    ],
  );
});

test('the procurement is C-1, a 50 USD monthly tool from Acme, and an override changes only its field', () => {
  assert.deepEqual(
    [makePlanCost(), makePlanCost() === makePlanCost(), makePlanCost({ vendor: 'Lumen Works' }).vendor],
    [
      {
        ...{ id: 'C-1', kind: 'tool', title: 'Design tool', vendor: 'Acme', project: 'site', amount: 50 },
        ...{ currency: 'USD', billing: 'month', from: '2026-12-01', to: null, seats: null, owner: null, note: '' },
        log: [],
      },
      false,
      'Lumen Works',
    ],
  );
});

test('the day away is Dana’s, sick on 7 Dec 2026, and an override changes only its field', () => {
  assert.deepEqual(
    [makeDayAway(), makeDayAway() === makeDayAway(), makeDayAway({ person: 'pm-1' }).person],
    [{ person: 'dev-1', from: '2026-12-07', to: '2026-12-07', note: 'Sick', hours: null }, false, 'pm-1'],
  );
});
