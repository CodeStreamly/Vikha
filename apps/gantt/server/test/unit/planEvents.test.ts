// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What happened in the plan, read from what it keeps: a milestone's moves of its due day, a milestone late from the
 * day after its due day while not done, each receipt added, a payment come due by contract while money is owed, each
 * procurement added; up to today, oldest first, each with an id that stays the same.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { DateChange } from '@vikha/domain';
import { planEvents } from '../../src/domain/planEvents.ts';
import { makeLogEntry } from '../factories.ts';
import { makeEmptyPlan, makeMilestone, makePlanCost, makePlanPayment } from '../planning.ts';

/** A move of a milestone's due day from 1 to 10 Dec 2026, made by Dana on 2 Dec. */
function makeMove(over: Partial<DateChange> = {}): DateChange {
  return { field: 'due', from: '2026-12-01', to: '2026-12-10', by: 'Dana', at: '2026-12-02', ...over };
}

test('a move of a milestone’s due day is an event on the day it was made; a start move or one with no day is none', () => {
  const history = [makeMove(), makeMove({ field: 'start' }), makeMove({ at: null })];
  const plan = makeEmptyPlan({
    items: [makeMilestone({ history }), makeMilestone({ key: 'AC-2', type: 'task', history })],
  });
  assert.deepEqual(planEvents(plan, 'milestone.moved', '2026-12-03'), [
    {
      id: 'milestone.moved:AC-1:2026-12-02:2026-12-01:2026-12-10',
      at: '2026-12-02',
      data: { milestone: 'AC-1', title: 'Launch', project: 'site', from: '2026-12-01', to: '2026-12-10', by: 'Dana' },
    },
  ]);
});

test('a milestone is late from the day after its due day, unless it is done or has no due day', () => {
  const items = [
    makeMilestone({ key: 'AC-1', due: '2026-12-01' }),
    makeMilestone({ key: 'AC-2', due: '2026-12-02' }),
    makeMilestone({ key: 'AC-3', due: '2026-12-01', cat: 'done' }),
    makeMilestone({ key: 'AC-4', due: null }),
    makeMilestone({ key: 'AC-5', due: '2026-12-03' }),
  ];
  const late = planEvents(makeEmptyPlan({ items }), 'milestone.late', '2026-12-03');
  assert.deepEqual(late, [
    {
      id: 'milestone.late:AC-1:2026-12-01',
      at: '2026-12-02',
      data: { milestone: 'AC-1', title: 'Launch', project: 'site', due: '2026-12-01' },
    },
    {
      id: 'milestone.late:AC-2:2026-12-02',
      at: '2026-12-03',
      data: { milestone: 'AC-2', title: 'Launch', project: 'site', due: '2026-12-02' },
    },
  ]);
});

test('each receipt added is an event at the moment it was recorded; its edits and deletes are none', () => {
  const log = [
    makeLogEntry('receipt.add', { summary: 'received 100 EUR' }),
    makeLogEntry('receipt.delete'),
    makeLogEntry('receipt.add', { at: '2026-12-02T09:00', summary: 'received 50 EUR', comment: 'bank' }),
  ];
  const events = planEvents(makeEmptyPlan({ payments: [makePlanPayment({ log })] }), 'payment.received', '2026-12-03');
  const told = { payment: 'P-1', title: 'Milestone 1', project: 'site', currency: 'EUR' };
  assert.deepEqual(events, [
    {
      id: 'payment.received:P-1:2',
      at: '2026-12-02T09:00',
      data: { ...told, summary: 'received 50 EUR', comment: 'bank', by: 'dev-1' },
    },
    {
      id: 'payment.received:P-1:0',
      at: '2026-12-03T14:05',
      data: { ...told, summary: 'received 100 EUR', comment: '', by: 'dev-1' },
    },
  ]);
});

test('a payment comes due on its day by contract while money is owed on it, not before and not once paid', () => {
  const payments = [
    makePlanPayment({ id: 'P-1', received: [{ date: '2026-11-30', amount: 400.1 }] }),
    makePlanPayment({ id: 'P-2', dueByContract: '2026-12-04' }),
    makePlanPayment({ id: 'P-3', received: [{ date: '2026-11-30', amount: 1000 }] }),
    makePlanPayment({ id: 'P-4', dueByContract: '2026-12-03' }),
  ];
  const due = planEvents(makeEmptyPlan({ payments }), 'payment.due', '2026-12-03');
  const told = { title: 'Milestone 1', project: 'site', amount: 1000, currency: 'EUR' };
  assert.deepEqual(due, [
    {
      id: 'payment.due:P-1:2026-12-01',
      at: '2026-12-01',
      data: { ...told, payment: 'P-1', due: '2026-12-01', owed: 599.9 },
    },
    {
      id: 'payment.due:P-4:2026-12-03',
      at: '2026-12-03',
      data: { ...told, payment: 'P-4', due: '2026-12-03', owed: 1000 },
    },
  ]);
});

test('each procurement added is an event at the moment it was recorded; its edits are none', () => {
  const log = [makeLogEntry('cost.add', { comment: 'for the team' }), makeLogEntry('cost.edit')];
  const events = planEvents(makeEmptyPlan({ costs: [makePlanCost({ log })] }), 'procurement.added', '2026-12-03');
  assert.deepEqual(events, [
    {
      id: 'procurement.added:C-1:0',
      at: '2026-12-03T14:05',
      data: {
        ...{ procurement: 'C-1', kind: 'tool', title: 'Design tool', vendor: 'Acme', project: 'site', amount: 50 },
        ...{ currency: 'USD', billing: 'month', summary: 'Received', comment: 'for the team', by: 'dev-1' },
      },
    },
  ]);
});

test('an event dated after today is not told yet, and a plan without money has no money events', () => {
  const log = [makeLogEntry('cost.add', { at: '2026-12-04T08:00' })];
  const plan = makeEmptyPlan({ costs: [makePlanCost({ log })] });
  const bare = makeEmptyPlan();
  delete bare.payments;
  delete bare.costs;
  assert.deepEqual(
    [
      planEvents(plan, 'procurement.added', '2026-12-03'),
      planEvents(bare, 'payment.received', '2026-12-03'),
      planEvents(bare, 'payment.due', '2026-12-03'),
      planEvents(bare, 'procurement.added', '2026-12-03'),
    ],
    [[], [], [], []],
  );
});

test('a payment without a log and a procurement not saved yet are read as having no steps', () => {
  const payments = [makePlanPayment()];
  const costs = [makePlanCost({ id: null, log: [makeLogEntry('cost.add')] })];
  const plan = makeEmptyPlan({ payments, costs });
  assert.deepEqual(
    [planEvents(plan, 'payment.received', '2026-12-03'), planEvents(plan, 'procurement.added', '2026-12-03')[0]?.id],
    [[], 'procurement.added::0'],
  );
});

test('a due day set for the first time, and one cleared, each move a milestone with the side it lacks left empty', () => {
  const history = [makeMove({ from: null }), makeMove({ to: null, at: '2026-12-03T09:30' })];
  const moved = planEvents(makeEmptyPlan({ items: [makeMilestone({ history })] }), 'milestone.moved', '2026-12-03');
  assert.deepEqual(
    moved.map((event) => [event.id, event.at, event.data['from'], event.data['to']]),
    [
      ['milestone.moved:AC-1:2026-12-02::2026-12-10', '2026-12-02', null, '2026-12-10'],
      ['milestone.moved:AC-1:2026-12-03:2026-12-01:', '2026-12-03', '2026-12-01', null],
    ],
  );
});

test('events of the same moment come in the order of their ids', () => {
  const costs = [
    makePlanCost({ id: 'C-2', log: [makeLogEntry('cost.add')] }),
    makePlanCost({ log: [makeLogEntry('cost.add')] }),
  ];
  const added = planEvents(makeEmptyPlan({ costs }), 'procurement.added', '2026-12-03');
  assert.deepEqual(
    added.map((event) => event.id),
    ['procurement.added:C-1:0', 'procurement.added:C-2:0'],
  );
});
