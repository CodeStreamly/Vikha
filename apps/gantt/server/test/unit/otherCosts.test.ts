// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The company's other costs: what their window may record, and what only they may say. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { CostChange, GanttCost } from '@vikha/domain';
import { checked } from '../../src/domain/costs.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { makePlanCost } from '../planning.ts';
import { makeRent } from '../otherCosts.ts';
import { makeFee } from '../support.ts';

/** What a cost may refer to. */
const KNOWN = {
  people: new Set(['dev-1']),
  owners: new Set(['dev-1']),
  projects: new Set(['site']),
  payments: new Set(['PL-1']),
};

/** A new cost entered by dev-1. */
const ADDED: CostChange = { action: 'cost.add', by: 'dev-1', comment: 'the lease', summary: 'Added' };

/** A cost with no category. */
function withoutCategory(cost: GanttCost): GanttCost {
  const bare = { ...cost };
  delete bare.category;
  return bare;
}

test.each([
  ['rent', 'month'],
  ['bank', 'month'],
  ['accounting', 'month'],
  ['legal', 'once'],
  ['taxes', 'year'],
  ['office', 'once'],
  ['other', 'year'],
] as const)('AC4: another cost under «%s», paid «%s», is kept with its category and its days', (category, billing) => {
  const kept = checked(makeRent({ category, billing, to: '2026-12-31' }), ADDED, KNOWN);
  assert.deepEqual(
    [kept.kind, kept.category, kept.billing, kept.from, kept.to],
    ['overhead', category, billing, '2026-01-01', '2026-12-31'],
  );
});

test('AC5: another cost is kept for the whole company or for the project it names', () => {
  const kept = [null, 'site'].map((project) => checked(makeRent({ project }), ADDED, KNOWN).project);
  assert.deepEqual(kept, [null, 'site']);
});

test('AC4: a cost of another kind keeps no category', () => {
  assert.equal(Object.hasOwn(checked(makePlanCost({ id: null }), ADDED, KNOWN), 'category'), false);
});

test.each([
  [withoutCategory(makeRent()), 'say its category, one of: rent, bank, accounting, legal, taxes, office, other'],
  [makePlanCost({ id: null, category: 'rent' }), 'only a cost of «Other costs» has a category'],
  [makeFee({ category: 'bank' }), 'only a cost of «Other costs» has a category'],
  [makeRent({ payments: ['PL-1'] }), 'only a fee names the client payments it was paid for'],
  [makeRent({ project: 'nowhere' }), 'project nowhere is not on the plan'],
] satisfies [GanttCost, string][])('AC4: another cost that cannot be kept says why: %#', (cost, reason) => {
  assert.throws(() => checked(cost, ADDED, KNOWN), new RefusedError(reason));
});
