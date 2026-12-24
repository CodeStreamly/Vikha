// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agreement on a person's card: its kinds in the words the page sends and the server keeps, and its fields, by which
 * the server leaves it out of the card of one who may not see it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { AGREEMENT_FIELDS, CONTRACT_KINDS, type CardAgreement } from '../src/personCard.ts';

test('an agreement is none, a contractor’s, an employee’s or another, in the design system’s words', () => {
  assert.deepEqual(CONTRACT_KINDS, ['none', 'contractor', 'employee', 'other']);
});

test('the fields named as the agreement’s are all a whole agreement has, so none of it is left on a card it is taken off', () => {
  const agreement: CardAgreement = {
    contract: 'contractor',
    contractFrom: '2026-01-01',
    contractTo: null,
    terms: 'Paid by the month',
  };
  assert.deepEqual(AGREEMENT_FIELDS.toSorted(), Object.keys(agreement).toSorted());
});
