// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as GanttApp takes it: the server's plan indexed by key, and the empty plan of the loading and error states.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyPlan, prepare, type ServerPlan } from '../../../src/domain/plan.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { plan } from '../../fixtures.ts';

void test('prepare indexes items by key and keeps the plan', () => {
  const read = plan();
  const prepared = prepare(read);
  assert.deepEqual(Object.keys(prepared.byKey), ['DEMO-1', 'DEMO-2']);
  assert.equal(prepared.asOf, read.asOf);
});

void test('#729: a plan that says nothing of the money is handed on so, one that does with its own', () => {
  const finance = { reporting: 'EUR', rates: { EUR: 1, USD: 0.92 }, paidShare: 0.9 };
  const [none, some] = [prepare(plan()), prepare({ ...plan(), finance })];
  assert.deepEqual(['finance' in none, some.finance], [false, finance]);
});

/** The money of a company whose own rate is of the euro, with the bank's rate of a zloty offered beside it. */
function makeOffering(): NonNullable<ServerPlan['finance']> {
  return { reporting: 'USD', rates: { USD: 1, EUR: 1.2 }, paidShare: 0.95, offered: { PLN: 0.25 } };
}

void test('AC1: a sum may be in a currency offered, and counts at the rate it is offered at', async () => {
  const { GanttMoney } = await openDesignSystem();
  const read = prepare({ ...plan(), finance: makeOffering() });
  assert.deepEqual(GanttMoney.currencies(read), ['USD', 'EUR', 'PLN']);
  assert.equal(GanttMoney.toReporting(read, 4000, 'PLN'), 1000);
});

void test('AC3: a rate the company keeps wins over the one offered for the same currency', () => {
  const read = prepare({ ...plan(), finance: { ...makeOffering(), offered: { EUR: 1.15, PLN: 0.25 } } });
  assert.deepEqual(read.finance?.rates, { USD: 1, EUR: 1.2, PLN: 0.25 });
});

/** Acme: Pat owns it, Lee leads the team Pat and Dana are on. */
function makeLedTeam(): ServerPlan {
  const ids = ['pat', 'lee', 'dana'] as const;
  const people = ids.map((id) => ({ id, name: id, short: id, norm: 40 }));
  const roles = { pat: 'owner', lee: 'member', dana: 'member' } as const;
  const members = ids.map((person) => ({ person, role: roles[person], state: 'active' as const }));
  const teams = [{ id: 'site', name: 'Site', lead: 'lee', members: [...ids], claimLimit: null, cap: null }];
  return { ...plan(), people, members, teams };
}

void test('GanttApp names who answers for time off as Vikha keeps it: one yes for every kind, none for the owner', async () => {
  const { GanttOffChain } = await openDesignSystem();
  const read = prepare(makeLedTeam());
  const answering = (id: string): unknown =>
    Object.entries(GanttOffChain.asked(read, id) ?? {}).map(([kind, { chain, told }]) => [
      kind,
      chain.map(({ person }) => person),
      told,
    ]);
  assert.deepEqual(answering('dana'), [
    ['leave', ['pat'], []],
    ['unpaid', ['pat'], []],
    ['sick', ['pat'], []],
    ['other', ['pat'], []],
  ]);
  assert.deepEqual(answering('pat'), [
    ['leave', [], []],
    ['unpaid', [], []],
    ['sick', [], []],
    ['other', [], []],
  ]);
});

void test('the empty plan has every list GanttApp reads, and nothing in them', () => {
  const e = emptyPlan('2026-12-03');
  assert.deepEqual([e.people, e.timeOff, e.projects, e.items, e.byKey], [[], [], [], [], {}]);
  assert.equal(e.today, '2026-12-03');
});
