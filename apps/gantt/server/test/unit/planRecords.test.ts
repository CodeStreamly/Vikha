// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The decisions put into the plan beside its money: as kept, each about the project as it is now, and none where
 * nobody keeps them; how the plan says since when its money is known; and the statuses and types the workspace keeps.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { withRecords } from '../../src/application/planRecords.ts';
import type { DecisionsStore } from '../../src/application/ports.ts';
import { makeCheckDecision, makeDismissed, MemoryDecisions } from '../decisions.ts';
import { makeEmptyPlan } from '../planning.ts';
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

test('a plan whose every payment is placed lists none off the chart', async () => {
  const payments = await loadedPayments();
  payments.stored.clear();
  const plan = await withMoney(payments);
  assert.deepEqual([plan.payments, 'unplaced' in plan], [[], false]);
});

/** The statuses and types of a plan built over this store. */
async function workFrom(work: MemoryWork | null): Promise<unknown> {
  return (await withRecords(makeEmptyPlan(), { payments: new MemoryPayments(), work }, (project) => project)).plan.work;
}

test('AC1 AC2: the plan holds the statuses and types as kept, though none is one a workspace starts with', async () => {
  const none = { statuses: [], types: [] };
  assert.deepEqual(
    [await workFrom(new MemoryWork(makeLumenWork())), await workFrom(new MemoryWork(none))],
    [makeLumenWork(), none],
  );
});

test('a plan of a copy that holds no workspace has the statuses and types one starts with', async () => {
  assert.deepEqual(await workFrom(null), USUAL_WORK);
});
