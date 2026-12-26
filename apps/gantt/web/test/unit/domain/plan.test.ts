// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as GanttApp takes it: the server's plan indexed by key, and the empty plan of the loading and error states.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyPlan, prepare } from '../../../src/domain/plan.ts';
import { plan } from '../../fixtures.ts';

void test('prepare indexes items by key and keeps the plan', () => {
  const read = plan();
  const prepared = prepare(read);
  assert.deepEqual(Object.keys(prepared.byKey), ['DEMO-1', 'DEMO-2']);
  assert.equal(prepared.asOf, read.asOf);
});

void test('a plan with no payments yet has a currency to add the first one in; one with payments keeps its own', () => {
  const finance = { reporting: 'EUR', rates: { EUR: 1, USD: 0.92 }, paidShare: 0.9 };
  const [none, some] = [prepare(plan()), prepare({ ...plan(), finance })];
  assert.deepEqual(
    [none.finance, some.finance],
    [
      { reporting: 'USD', rates: { USD: 1 }, paidShare: 0.95 },
      { reporting: 'EUR', rates: { EUR: 1, USD: 0.92 }, paidShare: 0.9 },
    ],
  );
});

void test('the empty plan has every list GanttApp reads, and nothing in them', () => {
  const e = emptyPlan('2026-12-03');
  assert.deepEqual([e.people, e.timeOff, e.projects, e.items, e.byKey], [[], [], [], [], {}]);
  assert.equal(e.today, '2026-12-03');
});
