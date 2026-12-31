// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Procurements and referral fees: what the procurement window may record, the id of a new one, and its log entry.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { CostAction, CostChange, GanttCost } from '@vikha/domain';
import { checked, nextId } from '../../src/domain/costs.ts';
import { logged, RefusedError } from '../../src/domain/recording.ts';
import { makeFee } from '../support.ts';

/** What a procurement may refer to. */
const KNOWN = {
  people: new Set(['dev-1']),
  owners: new Set(['dev-1']),
  projects: new Set(['alpha']),
  payments: new Set(['PL-1', 'PL-2']),
};

/** A change by dev-1; any field may be given. */
function makeChange(action: CostAction = 'cost.add', over: Partial<CostChange> = {}): CostChange {
  return { action, by: 'dev-1', comment: 'from the payments sheet', summary: 'Added', ...over };
}

/** A monthly tool of the project alpha, new. */
function makeTool(over: Partial<GanttCost> = {}): GanttCost {
  const fee = makeFee();
  delete fee.payments;
  return {
    ...fee,
    kind: 'tool',
    title: 'Team plan',
    vendor: 'Acme Tools',
    project: 'alpha',
    billing: 'month',
    amount: 30,
    ...over,
  };
}

test('a fee tied to client payments is kept as sent', () => {
  const kept = checked(makeFee({ payments: ['PL-1', 'PL-2'] }), makeChange(), KNOWN);
  assert.deepEqual([kept.payments, kept.log, kept.id], [['PL-1', 'PL-2'], [], null]);
});

test('a tool keeps no payments key, and its texts are trimmed', () => {
  const kept = checked(makeTool({ title: ' Team plan ', vendor: ' Acme Tools ' }), makeChange(), KNOWN);
  assert.deepEqual(
    [Object.hasOwn(kept, 'payments'), kept.billing, kept.title, kept.vendor],
    [false, 'month', 'Team plan', 'Acme Tools'],
  );
});

test.each([
  [makeFee({ title: '  ' }), 'say what we buy (up to 200 characters), and the vendor in up to 200'],
  [makeFee({ vendor: 'v'.repeat(201) }), 'say what we buy (up to 200 characters), and the vendor in up to 200'],
  [makeFee({ amount: -1 }), 'the amount is 0 or more'],
  [makeFee({ amount: 1e12 }), 'the amount is 0 or more'],
  [makeFee({ currency: 'usd' }), 'a currency code is needed (USD, EUR, USDT)'],
  [makeFee({ billing: 'month' }), 'a fee is paid once'],
  [makeFee({ payments: ['PL-9'] }), 'no client payment PL-9 in our database'],
  [makeFee({ project: 'nowhere' }), 'project nowhere is not on the plan'],
  [makeFee({ owner: 'ghost' }), 'owner ghost is not on the plan'],
  [makeFee({ from: '2026-13-01' }), 'from: a day as YYYY-MM-DD is needed'],
  [makeTool({ to: 'soon' }), 'to: a day as YYYY-MM-DD is needed'],
  [makeTool({ to: '2026-01-01' }), 'the last day is not before the first'],
  [makeTool({ seats: 0 }), 'seats: a whole number, 1 or more'],
  [makeTool({ payments: ['PL-1'] }), 'only a fee names the client payments it was paid for'],
  [makeFee({ currency: 'EUR', rate: 0 }), 'the rate must be above zero'],
  [makeFee({ currency: 'EUR', rate: 1e12, rateSource: 'manual' }), 'the rate must be above zero'],
  [makeFee({ currency: 'EUR', rate: 1.1 }), 'the rate needs its source (nbu or manual)'],
  [makeFee({ note: 'x'.repeat(2001) }), 'the note is up to 2000 characters'],
] satisfies [GanttCost, string][])('what cannot be kept says why: %#', (cost, reason) => {
  assert.throws(() => checked(cost, makeChange(), KNOWN), new RefusedError(reason));
});

test('a fee in another currency with its rate is kept', () => {
  const kept = checked(makeFee({ currency: 'EUR', rate: 1.08, rateSource: 'nbu' }), makeChange(), KNOWN);
  assert.deepEqual([kept.rate, kept.rateSource], [1.08, 'nbu']);
});

test('a tool of one seat that costs nothing is kept', () => {
  const kept = checked(makeTool({ seats: 1, amount: 0 }), makeChange(), KNOWN);
  assert.deepEqual([kept.seats, kept.amount], [1, 0]);
});

test('a tool with seats, an end and a project and an owner of the plan is kept', () => {
  const kept = checked(makeTool({ seats: 3, to: '2026-12-31', owner: 'dev-1' }), makeChange(), KNOWN);
  assert.deepEqual([kept.seats, kept.to, kept.owner], [3, '2026-12-31', 'dev-1']);
});

test.each([
  [{ by: 'ghost' }, 'who enters it is not a person of the plan'],
  [{ comment: ' ' }, 'a comment is required (up to 2000 characters)'],
  [{ comment: 'x'.repeat(2001) }, 'a comment is required (up to 2000 characters)'],
  [{ summary: '' }, 'the change needs its summary (up to 500 characters)'],
] satisfies [Partial<CostChange>, string][])('the change needs its author, comment and summary: %j', (over, reason) => {
  assert.throws(() => checked(makeFee(), makeChange('cost.add', over), KNOWN), new RefusedError(reason));
});

test('a new one has no id and a kept one has its own', () => {
  assert.throws(() => checked(makeFee({ id: 'CO-001' }), makeChange('cost.add'), KNOWN), /a new procurement has no id/);
  assert.throws(() => checked(makeFee(), makeChange('cost.edit'), KNOWN), /which procurement/);
  assert.throws(() => checked(makeFee(), makeChange('cost.delete'), KNOWN), /which procurement/);
  assert.equal(checked(makeFee({ id: 'CO-001' }), makeChange('cost.edit'), KNOWN).id, 'CO-001');
});

test('ids follow the highest held', () => {
  assert.equal(nextId([]), 'CO-001');
  assert.equal(nextId(['CO-009', 'CO-002', 'X-77']), 'CO-010');
  assert.equal(nextId(['CO-1234']), 'CO-1235');
});

test('the log entry is trimmed and stamped', () => {
  assert.deepEqual(logged(makeChange('cost.add', { comment: ' why ', summary: ' what ' }), '2026-12-04T21:50'), {
    at: '2026-12-04T21:50',
    by: 'dev-1',
    action: 'cost.add',
    summary: 'what',
    comment: 'why',
  });
});
