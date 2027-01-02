// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The decisions put into the plan beside its money: as kept, each about the project as it is now, and none where
 * nobody keeps them; how the plan says since when its money is known; and the statuses and types the workspace keeps.
 */
import assert from 'node:assert/strict';
import { moneyOf, USUAL_PRIORITIES, USUAL_WORK, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { withRecords } from '../../src/application/planRecords.ts';
import type { DecisionsStore } from '../../src/application/ports.ts';
import { makeCheckDecision, makeDismissed, MemoryDecisions } from '../decisions.ts';
import { makeTwoProjectPlan } from '../exporting.ts';
import { makeEmptyPlan } from '../planning.ts';
import { makeChoice, makeKept, makeRanked } from '../priorities.ts';
import { makeLogEntry } from '../factories.ts';
import { loadedPayments, MemoryPayments, storedPayment } from '../support.ts';
import { MemoryWork } from '../memoryWork.ts';
import { makeLumenWork } from '../work.ts';

/** The plan with these decisions put in, its project «draft» known as the site now. */
async function recorded(decisions: DecisionsStore | null): Promise<GanttPlan> {
  const now = (project: string | null): string | null => (project === 'draft' ? 'site' : project);
  return (await withRecords(makeEmptyPlan(), { payments: new MemoryPayments(), decisions }, now)).plan;
}

test('AC5: the decisions are in the plan, each about the project as it is now', async () => {
  const said = [{ item: 'AC-1', mark: 'noDate', isOn: true } as const];
  const checks = [makeCheckDecision({ project: 'draft' }), makeCheckDecision({ project: null })];
  const plan = await recorded(
    new MemoryDecisions({ checks, dismissed: [makeDismissed({ project: 'draft' })], marks: said }),
  );
  assert.deepEqual(
    [plan.checks, plan.dismissed, plan.marks],
    [[makeCheckDecision(), makeCheckDecision({ project: null })], [makeDismissed()], { 'AC-1': { noDate: true } }],
  );
});

test('a plan of a copy that keeps no decisions holds none', async () => {
  const plan = await recorded(null);
  assert.deepEqual(
    ['checks', 'dismissed', 'marks'].filter((part) => part in plan),
    [],
  );
});

/** The plan with the money of this store put in. */
async function withMoney(payments: MemoryPayments): Promise<GanttPlan> {
  return (await withRecords(makeEmptyPlan(), { payments }, (project) => project)).plan;
}

test('the money is as of the last change of any payment, whichever payment comes first', async () => {
  const payments = await loadedPayments();
  const changedAt = (id: string, at: string): void => {
    payments.stored.set(id, { ...storedPayment(id), log: [makeLogEntry('receipt.add', { at })] });
  };
  const before = (await withMoney(payments)).paymentsAsOf;
  changedAt('PL-1', '2026-12-05T09:00');
  changedAt('PL-2', '2026-12-04T09:00');
  assert.deepEqual([before, (await withMoney(payments)).paymentsAsOf], ['2026-12-01T10:00', '2026-12-05T09:00']);
});

test('a change of a payment nothing is to be received of leaves the day the money is as of', async () => {
  const payments = await loadedPayments();
  const log = [makeLogEntry('receipt.add', { at: '2026-12-06T09:00' })];
  payments.stored.set('PL-1', { ...storedPayment('PL-1'), amount: moneyOf(0, 'EUR'), log });
  assert.equal((await withMoney(payments)).paymentsAsOf, '2026-12-01T10:00');
});

test('a plan whose every payment is placed lists none off the chart', async () => {
  const payments = await loadedPayments();
  payments.stored.clear();
  const plan = await withMoney(payments);
  assert.deepEqual([plan.payments, 'unplaced' in plan], [[], false]);
});

/** The plan built over these lists, with these projects. */
async function planFrom(work: MemoryWork | null, projects: GanttPlan['projects'] = []): Promise<GanttPlan> {
  const sources = { payments: new MemoryPayments(), work };
  return (await withRecords(makeEmptyPlan({ projects }), sources, (project) => project)).plan;
}

test('AC1 AC2: the plan holds the statuses and types as kept, though none is one a workspace starts with', async () => {
  const none = { statuses: [], types: [] };
  assert.deepEqual(
    [(await planFrom(new MemoryWork(makeLumenWork()))).work, (await planFrom(new MemoryWork(none))).work],
    [
      { ...makeLumenWork(), ...USUAL_PRIORITIES },
      { ...none, ...USUAL_PRIORITIES },
    ],
  );
});

test('a plan of a copy that holds no workspace has the statuses and types one starts with', async () => {
  assert.deepEqual((await planFrom(null)).work, { ...USUAL_WORK, ...USUAL_PRIORITIES });
});

test('#808 AC1 AC2: the plan holds the priorities in their order, and on a project what it chose of them as it is now', async () => {
  const before = { ids: ['normal'], first: 'normal', notes: {} };
  const held = makeTwoProjectPlan().projects.map((project) => ({ ...project, priorities: before }));
  const [first, second] = held.map(({ id }) => id);
  assert.ok(first !== undefined && second !== undefined);
  const work = new MemoryWork(makeKept({ choices: new Map([[first, makeChoice()]]) }));
  const plan = await planFrom(work, held);
  const choices = plan.projects.map(({ id, priorities }) => [id, priorities]);
  assert.deepEqual(
    [plan.work, choices],
    [
      { ...USUAL_WORK, ...makeRanked() },
      [
        [first, makeChoice()],
        [second, undefined],
      ],
    ],
  );
});
