// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What happened in the plan, read from what it keeps: a milestone's moves of its due day, a milestone late from the
 * day after its due day while not done, each receipt added, a payment come due on its expected day while money is
 * owed, each procurement added, a person over capacity; up to today, oldest first, each with an id that stays the same.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { loadRulesOf, type GanttPayment } from '@vikha/domain';
import { planEvents } from '../../src/domain/planEvents.ts';
import { makeLogEntry } from '../factories.ts';
import { makeOut, makeQuestion } from '../openPayments.ts';
import { makeEmptyPlan, makeMilestone, makeMove, makePlanCost, makePlanPayment, makeReading } from '../planning.ts';

test('a move of a milestone’s due day is an event on the day it was made; a start move or one with no day is none', () => {
  const history = [makeMove(), makeMove({ field: 'start' }), makeMove({ at: null })];
  const plan = makeEmptyPlan({
    items: [makeMilestone({ history }), makeMilestone({ key: 'AC-2', type: 'task', history })],
  });
  assert.deepEqual(planEvents(plan, 'milestone.moved', makeReading()), [
    {
      id: 'milestone.moved:AC-1:2026-12-02:2026-12-01:2026-12-10',
      at: '2026-12-02',
      data: { milestone: 'AC-1', title: 'Launch', project: 'site', from: '2026-12-01', to: '2026-12-10', by: 'Dana' },
    },
  ]);
});

test('a milestone is late from the day after its due day, unless it is done, canceled, ongoing or has no due day', () => {
  const items = [
    makeMilestone({ key: 'AC-1', due: '2026-12-01' }),
    makeMilestone({ key: 'AC-2', due: '2026-12-02' }),
    makeMilestone({ key: 'AC-3', due: '2026-12-01', cat: 'done' }),
    makeMilestone({ key: 'AC-4', due: null }),
    makeMilestone({ key: 'AC-5', due: '2026-12-03' }),
    makeMilestone({ key: 'AC-6', due: '2026-12-01', status: 'Canceled' }),
    makeMilestone({ key: 'AC-7', due: '2026-12-01', loe: true }),
  ];
  const late = planEvents(makeEmptyPlan({ items }), 'milestone.late', makeReading());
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

test('#816 AC3: a milestone called by another key is no new event, and is told by the key it has now', () => {
  const late = { formerKeys: ['OLD-1', 'OLD-7'], due: '2026-12-01', history: [makeMove()] };
  const plan = makeEmptyPlan({ items: [makeMilestone(late)] });
  const [moved, overdue] = (['milestone.moved', 'milestone.late'] as const).map((kind) =>
    planEvents(plan, kind, makeReading()).map((event) => [event.id, event.data]),
  );
  assert.partialDeepStrictEqual(moved, [
    ['milestone.moved:OLD-1:2026-12-02:2026-12-01:2026-12-10', { milestone: 'AC-1' }],
  ]);
  assert.partialDeepStrictEqual(overdue, [['milestone.late:OLD-1:2026-12-01', { milestone: 'AC-1' }]]);
});

test('each receipt added is an event at the moment it was recorded, naming an agent that did it; its edits and deletes are none', () => {
  const log = [
    makeLogEntry('receipt.add', { summary: 'received 100 EUR', agent: 'Agent' }),
    makeLogEntry('receipt.delete'),
    makeLogEntry('receipt.add', { at: '2026-12-02T09:00', summary: 'received 50 EUR', comment: 'bank' }),
  ];
  const events = planEvents(makeEmptyPlan({ payments: [makePlanPayment({ log })] }), 'payment.received', makeReading());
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
      data: { ...told, summary: 'received 100 EUR', comment: '', by: 'dev-1', agent: 'Agent' },
    },
  ]);
});

test('a payment of no milestone comes due on its day by contract while money is owed, not before, not once paid', () => {
  const payments = [
    makePlanPayment({ id: 'P-1', received: [{ date: '2026-11-30', amount: 400.1 }] }),
    makePlanPayment({ id: 'P-2', dueByContract: '2026-12-04' }),
    makePlanPayment({ id: 'P-3', received: [{ date: '2026-11-30', amount: 1000 }] }),
    makePlanPayment({ id: 'P-4', dueByContract: '2026-12-03' }),
  ];
  const due = planEvents(makeEmptyPlan({ payments }), 'payment.due', makeReading());
  const told = { title: 'Milestone 1', project: 'site', amount: 1000, currency: 'EUR' };
  assert.deepEqual(due, [
    {
      id: 'payment.due:P-1:2026-12-01',
      at: '2026-12-01',
      data: { ...told, payment: 'P-1', due: '2026-12-01', basis: 'contract', byContract: '2026-12-01', owed: 599.9 },
    },
    {
      id: 'payment.due:P-4:2026-12-03',
      at: '2026-12-03',
      data: { ...told, payment: 'P-4', due: '2026-12-03', basis: 'contract', byContract: '2026-12-03', owed: 1000 },
    },
  ]);
});

test('a payment of which the share that counts as paid has come is not told as due; one short of it is', () => {
  const came = (amount: number): Partial<GanttPayment> => ({ received: [{ date: '2026-11-30', amount }] });
  const payments = [makePlanPayment({ id: 'P-1', ...came(950) }), makePlanPayment({ id: 'P-2', ...came(949) })];
  const finance = { reporting: 'EUR', rates: { EUR: 1 }, paidShare: 0.95 };
  const due = planEvents(makeEmptyPlan({ payments, finance }), 'payment.due', makeReading());
  assert.deepEqual(
    due.map((event) => [event.id, event.data['owed']]),
    [['payment.due:P-2:2026-12-01', 51]],
  );
});

test('#564: a payment with no amount, in question or taken out never comes due', () => {
  const payments = [
    makePlanPayment({ id: 'P-1', amount: null, amountWhy: 'notAgreed' }),
    makePlanPayment({ id: 'P-2', question: makeQuestion() }),
    makePlanPayment({ id: 'P-3', out: makeOut() }),
  ];
  assert.deepEqual(planEvents(makeEmptyPlan({ payments }), 'payment.due', makeReading()), []);
});

test('a milestone’s payment comes due on the day it is expected, its terms after the invoice or the milestone', () => {
  const invoices = [{ id: 'INV-1', number: 'INV-1', date: '2026-11-25', amount: 1000 }];
  const payments = [
    makePlanPayment({ id: 'P-1', epic: 'AC-1', termsDays: 5, dueByContract: '2026-11-20', invoices }),
    makePlanPayment({ id: 'P-2', epic: 'AC-1', termsDays: 5, dueByContract: '2026-11-20' }),
    makePlanPayment({ id: 'P-3', epic: 'AC-2', dueByContract: '2026-11-20' }),
    makePlanPayment({ id: 'P-4', epic: 'AC-1', dueByContract: null }),
  ];
  const items = [makeMilestone(), makeMilestone({ key: 'AC-2', due: null })];
  const due = planEvents(makeEmptyPlan({ payments, items }), 'payment.due', makeReading({ today: '2026-12-15' }));
  assert.deepEqual(
    due.map(({ id, at, data: told }) => [id, at, told['due'], told['basis'], told['byContract']]),
    [
      ['payment.due:P-1:2026-11-30', '2026-11-30', '2026-11-30', 'invoice', '2026-11-20'],
      ['payment.due:P-4:2026-12-10', '2026-12-10', '2026-12-10', 'forecast', null],
      ['payment.due:P-2:2026-12-15', '2026-12-15', '2026-12-15', 'forecast', '2026-11-20'],
    ],
  );
});

test('a person over capacity in a week of the horizon is told on the day it is read, once a person and week', () => {
  const work = makeMilestone({
    key: 'AC-2',
    type: 'task',
    assignee: 'dana',
    start: '2026-12-07',
    due: '2026-12-18',
    estimate: 90,
  });
  const people = [{ id: 'dana', name: 'Dana', short: 'D', norm: 40 }];
  const plan = makeEmptyPlan({ items: [work], people, today: '2026-11-20' });
  const reading = makeReading({ load: { ...loadRulesOf(null), horizonWeeks: 2 } });
  assert.deepEqual(planEvents(plan, 'person.over_capacity', reading), [
    {
      id: 'person.over_capacity:dana:2026-12-07',
      at: '2026-12-03',
      data: { person: 'dana', name: 'Dana', week: '2026-12-07', hours: 45, norm: 40 },
    },
  ]);
});

test('each procurement added is an event at the moment it was recorded; its edits are none', () => {
  const log = [makeLogEntry('cost.add', { comment: 'for the team' }), makeLogEntry('cost.edit')];
  const events = planEvents(makeEmptyPlan({ costs: [makePlanCost({ log })] }), 'procurement.added', makeReading());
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
      planEvents(plan, 'procurement.added', makeReading()),
      planEvents(bare, 'payment.received', makeReading()),
      planEvents(bare, 'payment.due', makeReading()),
      planEvents(bare, 'procurement.added', makeReading()),
    ],
    [[], [], [], []],
  );
});

test('a payment without a log and a procurement not saved yet are read as having no steps', () => {
  const payments = [makePlanPayment()];
  const costs = [makePlanCost({ id: null, log: [makeLogEntry('cost.add')] })];
  const plan = makeEmptyPlan({ payments, costs });
  assert.deepEqual(
    [planEvents(plan, 'payment.received', makeReading()), planEvents(plan, 'procurement.added', makeReading())[0]?.id],
    [[], 'procurement.added::0'],
  );
});

test('a due day set for the first time, and one cleared, each move a milestone with the side it lacks left empty', () => {
  const history = [makeMove({ from: null }), makeMove({ to: null, at: '2026-12-03T09:30' })];
  const moved = planEvents(makeEmptyPlan({ items: [makeMilestone({ history })] }), 'milestone.moved', makeReading());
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
  const added = planEvents(makeEmptyPlan({ costs }), 'procurement.added', makeReading());
  assert.deepEqual(
    added.map((event) => event.id),
    ['procurement.added:C-1:0', 'procurement.added:C-2:0'],
  );
});
