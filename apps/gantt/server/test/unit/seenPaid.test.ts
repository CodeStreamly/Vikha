// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a payment stands on, as one who sees the payment and not the work is sent it: by its name and its dates, an
 * invoice and ongoing work too, so that the day the money is expected is theirs to count.
 */
import assert from 'node:assert/strict';
import { expectedDue, type GanttItem, type GanttPlan, type RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';
import { rightsByEach } from '../rights.ts';

/** To see all of a kind. */
const ALL = { do: ['see'], whose: 'projects' } as const;

/** A milestone, an invoice one and ongoing work of the site, each paid for but the last two; and Dana's task under the last. */
function makePaidWork(): GanttPlan {
  const billed = { assignee: 'dana', estimate: 5, spent: 2 };
  return makeEmptyPlan({
    people: [{ id: 'dana', name: 'Dana', short: 'D', norm: 40 }],
    projects: [{ id: 'site', name: 'Site', priority: 1, team: [] }],
    items: [
      makeMilestone({ key: 'AC-1' }),
      makeMilestone({ key: 'AC-2', invoice: true, ...billed }),
      makeMilestone({ key: 'AC-3', loe: true, due: '2026-12-20', ...billed }),
      makeMilestone({ key: 'AC-4', invoice: true }),
      makeMilestone({ key: 'AC-5', loe: true }),
      makeMilestone({ key: 'AC-6', type: 'task', assignee: 'dana', parent: 'AC-5', epic: 'AC-5' }),
    ],
    payments: ['AC-1', 'AC-2', 'AC-3'].map((epic) => makePlanPayment({ id: `P-${epic}`, epic })),
  });
}

/** The tasks one with these ticks on the site is sent: Dana, or somebody of no work. */
function itemsFor(can: RoleRows, person: string | null = null): GanttItem[] {
  const ground = { people: [{ id: 'dana' }], projects: [{ id: 'site', team: ['dana'] }] };
  const plan = makePaidWork();
  return planSeen(plan, { rights: rightsByEach([[can, ['site']]], ground, person), team: new Set(['dana']) }).items;
}

test('what a payment stands on is sent with it by name alone, ongoing work marked so', () => {
  const sent = itemsFor({ payments: ALL }).map(({ key, loe, due, assignee, estimate, spent, invoice }) => [
    ...[key, loe, due],
    ...[assignee, estimate, spent, invoice],
  ]);
  const nothing = [null, null, null, undefined];
  const { due } = makeMilestone();
  assert.deepEqual(sent, [
    ['AC-1', undefined, due, ...nothing],
    ['AC-2', undefined, due, ...nothing],
    ['AC-3', true, '2026-12-20', ...nothing],
  ]);
});

test('an invoice and ongoing work go by no payment that is closed, nor by none', () => {
  assert.deepEqual(
    itemsFor({ costs: ALL }).map(({ key }) => key),
    ['AC-1'],
  );
});

test('ongoing work one’s own task stands under is marked so, and is no milestone to its reader', () => {
  const sent = itemsFor({ tasks: { do: ['see'], whose: 'own' } }, 'dana').filter(
    ({ assignee, key }) => assignee === null || key === 'AC-6',
  );
  assert.deepEqual(
    sent.map(({ key, loe }) => [key, loe]),
    [
      ['AC-1', undefined],
      ['AC-5', true],
      ['AC-6', undefined],
    ],
  );
});

test('the day a payment is expected on is the same to one who sees the payments alone', () => {
  const { payments = [], items } = makePaidWork();
  const sent = itemsFor({ payments: ALL });
  assert.deepEqual(
    payments.map((payment) => expectedDue(sent, payment)),
    payments.map((payment) => expectedDue(items, payment)),
  );
});
