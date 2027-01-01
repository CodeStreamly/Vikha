// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems GanttApp finds on a plan with the page's rules on it are those the server sent: the design system makes
 * checks of its own, and none of them tells a person of a problem the server, its counts and an agent do not know.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROBLEM_RULES } from '@vikha/domain';
import type { GanttDataShape, GanttItem } from '../../../../design-system/index.d.ts';
import { DOMAIN_RULES } from '../../../src/application/rules.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePayment, plan } from '../../fixtures.ts';
import { makeWarning } from '../../problems.ts';

const { GanttDomain } = await openDesignSystem();

/** Open work of Dana's between two days, with the hours it is estimated at. */
function makeWork(item: GanttItem, [start, due]: readonly [string, string], estimate: number): GanttItem {
  return { ...item, type: 'task', cat: 'todo', status: 'To Do', assignee: 'dana', start, due, estimate };
}

/**
 * A plan of Thursday 3 Dec 2026 in which the design system finds problems by checks of its own: a task over its
 * estimate, one in the week Dana is away, and a payment whose milestone was cancelled.
 */
function makeTroubledPlan(): GanttDataShape {
  const [over, away, gone] = plan(['ACME-1', 'ACME-2', 'ACME-3']).items;
  assert.ok(over && away && gone);
  const people = [{ id: 'dana', name: 'Dana', short: 'D', norm: 40 }];
  const timeOff = [{ person: 'dana', from: '2026-12-07', to: '2026-12-11', note: 'Trip' }];
  const items = [
    { ...makeWork(over, ['2026-12-01', '2026-12-04'], 5), spent: 8 },
    makeWork(away, ['2026-12-07', '2026-12-11'], 30),
    { ...gone, type: 'epic' as const, status: 'Canceled' as const, due: '2026-12-20' },
  ];
  const payments = [makePayment({ epic: 'ACME-3', received: [] })];
  return prepare({ ...plan(), today: '2026-12-03', items, people, timeOff, payments });
}

/** The rules of the problems GanttApp finds on this plan, by the page's rules or by its own alone. */
function rulesFound(drawn: GanttDataShape, rules: typeof DOMAIN_RULES | null): readonly string[] {
  return GanttDomain.found(GanttDomain.carry(drawn, rules)).map(({ rule }) => rule);
}

void test('a problem the design system alone would find is not on the page, as the server sent none', () => {
  const drawn = makeTroubledPlan();
  const alone = rulesFound(drawn, null).filter((rule) => !PROBLEM_RULES.some((known) => known === rule));
  assert.deepEqual(alone, ['willSlip', 'overEstimate', 'payMilestoneCanceled']);
  assert.deepEqual(rulesFound(drawn, DOMAIN_RULES), []);
});

void test('the problems the server sent are on the page, and no other', () => {
  const drawn = { ...makeTroubledPlan(), problems: [makeWarning({ key: 'ACME-1', project: null })] };
  assert.deepEqual(rulesFound(drawn, DOMAIN_RULES), ['overdue']);
});
