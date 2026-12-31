// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of the planning rates go with what is sent (#791): on the plan of one who sees some of the money, in the answer
 * to an agent that asks for a part of it, and in an exported file.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, RoleRows, WorkspaceExport } from '@vikha/domain';
import { test } from 'vitest';
import { exported } from '../../src/domain/exporting.ts';
import { startingFinance } from '../../src/domain/importing.ts';
import { builtAsked, type PlanAsk } from '../../src/domain/planAsk.ts';
import { financeOf } from '../../src/domain/planningRates.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { makeTwoProjectPlan, makeUnplaced, makeWorkspaceView } from '../exporting.ts';
import { makeMilestone, makePlanCost, makePlanPayment } from '../planning.ts';
import { makeDayRates } from '../rates.ts';
import { rightsByEach } from '../rights.ts';

/** To see all of a kind on the projects of the role. */
const ALL = { do: ['see'], whose: 'projects' } as const;

/** Whose the zloty's rate is. */
const FROM = { name: 'National Bank of Ukraine', day: '2026-12-01' };

/** The site with a milestone, and this money alone; a zloty's rate taken on 1 Dec 2026 and another offered since. */
function makeRated(money: Pick<GanttPlan, 'payments' | 'unplaced' | 'costs'>): GanttPlan {
  const kept = { ...startingFinance(null), rates: { USD: 1, PLN: 0.24 }, rateSources: { PLN: FROM } };
  const none = { items: [makeMilestone({ key: 'AC-1' })], payments: [], unplaced: [], costs: [] };
  return makeTwoProjectPlan({ finance: financeOf(kept, makeDayRates()), ...none, ...money });
}

/** The rates that one with this role on the site is told, beside those they are only offered. */
function ratesTold(can: RoleRows, money: Parameters<typeof makeRated>[0]): unknown[] {
  const plan = makeRated(money);
  const { finance } = planSeen(plan, { rights: rightsByEach([[can, ['site']]], plan), team: new Set() });
  return [finance?.rates, finance?.rateSources];
}

/** The settings of the money in the file of one who sees the money of the site alone. */
function inFileOfSite(plan: GanttPlan): NonNullable<WorkspaceExport['money']>['finance'] | undefined {
  const rights = rightsByEach([[{ payments: ALL, costs: ALL }, ['site']]], plan);
  const from = { plan, view: makeWorkspaceView(), madeBy: '1.4.0', madeAt: '2026-12-03T20:15' };
  return exported(from, { rights, team: new Set() }, null).money?.finance;
}

/** What is offered beside the rates in the answer to this ask, by the names of what it holds. */
function toldFor(ask: PlanAsk): string[] {
  const built = { plan: makeRated({ payments: [makePlanPayment({ currency: 'PLN' })] }), notes: [] };
  const { plan } = builtAsked(built, ask, { me: 'dev-1', today: '2026-12-03', places: new Map() });
  return Object.keys(plan.finance ?? {}).toSorted();
}

test.each<[string, RoleRows, Parameters<typeof makeRated>[0]]>([
  ['a payment', { payments: ALL }, { payments: [makePlanPayment({ currency: 'PLN' })] }],
  ['a payment off the chart', { payments: ALL }, { unplaced: [makeUnplaced({ project: 'site', currency: 'PLN' })] }],
  ['a procurement', { costs: ALL }, { costs: [makePlanCost({ currency: 'PLN' })] }],
  [
    'the day of a payment closed to them',
    { costs: ALL, acceptance: ALL },
    { payments: [makePlanPayment({ epic: 'AC-1', trigger: 'after', currency: 'PLN' })] },
  ],
])('AC2: one sent only %s in the currency is told the rate it was taken at, and whose it is', (_, can, money) => {
  assert.deepEqual(ratesTold(can, money), [{ USD: 1, PLN: 0.24 }, { PLN: FROM }]);
});

test('AC8: a file says nothing of money on the projects its reader does not see', () => {
  const finance = { reporting: 'USD', rates: { USD: 1 }, paidShare: 0.95 };
  const closed = makeTwoProjectPlan({
    finance,
    payments: [makePlanPayment({ project: 'app' })],
    unplaced: [],
    costs: [],
  });
  const none = makeTwoProjectPlan({ finance, payments: [], unplaced: [], costs: [] });
  delete none.paymentsAsOf;
  const waiting = { ...none, unplaced: [makeUnplaced({ project: 'site', reason: 'noDate' })] };
  assert.deepEqual([closed, none, waiting].map(inFileOfSite), [null, null, finance]);
});

test('an agent that asks for some tasks is told the rates kept without the whole list of those offered', () => {
  const kept = ['paidShare', 'rateSources', 'rates', 'reporting'];
  const asks: PlanAsk[] = [{ task: 'AC-1' }, { statuses: ['To Do'] }, { dueBefore: '2026-12-31' }, { overdue: true }];
  assert.deepEqual(asks.map(toldFor), [kept, kept, kept, kept]);
});

test('one who asks for a project, a person or a period may add money there, and is told what is offered', () => {
  const whole = ['offered', 'offeredFrom', 'paidShare', 'rateSources', 'rates', 'reporting'];
  const asks: PlanAsk[] = [{ projects: ['site'] }, { mine: true }, { from: '2026-12-01' }, { overdue: false }];
  assert.deepEqual(asks.map(toldFor), [whole, whole, whole, whole]);
});
