// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Placing payments on the chart for every mix of project, date, milestone and amount: each payment is drawn, listed as not on
 * the chart, or left out as nothing to receive, exactly one of them, and a drawn one keeps its amount to the cent.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { money, type Money } from '@vikha/domain';
import { place } from '../../src/domain/placing.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import type { StoredPayment } from '../../src/domain/stored.ts';
import { sources, storedPayment } from '../support.ts';

/** The fixtures' plan, built once per property run. */
const plan = buildPlan(sources());

/** A payment with an agreed amount. */
type AgreedPayment = StoredPayment & { readonly amount: Money };

/** The fixtures' first payment, nothing received on it, with its project, date, milestone and amount drawn at random. */
const payments = fc
  .record({
    project: fc.constantFrom('acmewebsite', 'unknown', null),
    dueByContract: fc.constantFrom('2026-12-28', '2027-02-28', null),
    epic: fc.constantFrom('AC-2', 'AC-404', null),
    minor: fc.oneof(fc.constantFrom(-1, 0, 1), fc.integer({ min: -(10 ** 12), max: 10 ** 12 })),
  })
  .map(({ minor, ...drawn }): AgreedPayment => ({
    ...storedPayment('PL-1'),
    received: [],
    ...drawn,
    amount: money(minor, 'EUR'),
  }));

/** Where a payment went: drawn, not on the chart, or left out. */
function where(p: StoredPayment): string {
  const got = place([p], plan);
  return [
    got.payments.length > 0 ? 'drawn' : '',
    got.unplaced.length > 0 ? 'unplaced' : '',
    got.payments.length + got.unplaced.length === 0 && got.gaps.length === 1 ? 'left out' : '',
  ]
    .filter((at) => at !== '')
    .join('+');
}

/** Where the rule says a payment goes. */
function expected(p: AgreedPayment): string {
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
  const got = place([p], plan);
  assert.deepEqual(
    got.payments.map(({ amount }) => Math.round((amount ?? 0) * 100)),
    expected(p) === 'drawn' ? [p.amount.minor] : [],
  );
});
