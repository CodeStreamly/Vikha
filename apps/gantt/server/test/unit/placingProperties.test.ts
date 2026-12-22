// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Placing payments on the chart for every mix of project, date, milestone and amount: each payment is drawn, listed as not on
 * the chart, or left out as nothing to receive, exactly one of them, and a drawn one keeps its amount to the cent.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { money } from '@vikha/domain';
import { place } from '../../src/domain/placing.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import type { StoredPayment } from '../../src/domain/stored.ts';
import { sources, storedPayment } from '../support.ts';

/** The fixtures' plan, built once per property run. */
const plan = buildPlan(sources());

/** The fixtures' first payment with its project, date, milestone and amount drawn at random. */
const payments = fc
  .record({
    project: fc.constantFrom('acmewebsite', 'unknown', null),
    dueByContract: fc.constantFrom('2026-12-28', '2027-02-28', null),
    epic: fc.constantFrom('AC-2', 'AC-404', null),
    minor: fc.oneof(fc.constantFrom(-1, 0, 1), fc.integer({ min: -(10 ** 12), max: 10 ** 12 })),
  })
  .map(({ minor, ...drawn }): StoredPayment => ({
    ...storedPayment('PL-1'),
    ...drawn,
    amount: money(minor, 'EUR'),
  }));

/** Where a payment went: drawn, not on the chart, or left out. */
function where(p: StoredPayment): string {
  const got = place([p], { reporting: 'USD', rates: { EUR: 1.2 }, paidShare: 1, since: '2026-12-01T10:00' }, plan);
  return [
    got.payments.length > 0 ? 'drawn' : '',
    got.unplaced.length > 0 ? 'unplaced' : '',
    got.payments.length + got.unplaced.length === 0 && got.gaps.length === 1 ? 'left out' : '',
  ]
    .filter((at) => at !== '')
    .join('+');
}

/** Where the rule says a payment goes. */
function expected(p: StoredPayment): string {
  if (p.amount.minor <= 0) return 'left out';
  const isExpected = p.dueByContract !== null || p.epic === 'AC-2';
  return p.project === 'acmewebsite' && isExpected ? 'drawn' : 'unplaced';
}

test.prop([payments])(
  'every payment lands in exactly the one place its project, date, milestone and amount give',
  (p) => {
    assert.equal(where(p), expected(p));
  },
);

test.prop([payments])('a drawn payment keeps its amount to the cent', (p) => {
  const got = place([p], { reporting: 'USD', rates: {}, paidShare: 1, since: '2026-12-01T10:00' }, plan);
  assert.deepEqual(
    got.payments.map((shownPayment) => Math.round(shownPayment.amount * 100)),
    expected(p) === 'drawn' ? [p.amount.minor] : [],
  );
});
