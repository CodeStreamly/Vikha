// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The project ids records are kept under: those the stored payments carry, those a project's former names read as,
 * and what a change of the projects is told of them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PlanService } from '../../src/application/refresh.ts';
import { idsBefore } from '../../src/domain/projectNames.ts';
import { idsKeptUnder } from '../../src/domain/stored.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeKnown } from '../projects.ts';
import { loadedPayments, storedPayment } from '../support.ts';

test('a payment of no project is kept under no id', () => {
  assert.deepEqual([...idsKeptUnder([storedPayment('PL-3')], [])], []);
});

test('the ids are those of the payments and of the procurements, each once', () => {
  const payments = [storedPayment('PL-1'), storedPayment('PL-2'), storedPayment('PL-3')];
  assert.deepEqual([...idsKeptUnder(payments, ['lumenworks', 'acmewebsite'])], ['acmewebsite', 'lumenworks']);
});

test('a former name with no Latin letter or digit reads as no id', () => {
  const formerNames = [
    { name: '—', until: '2026-11-01' },
    { name: 'Lumen Works', until: '2026-11-20' },
  ];
  assert.deepEqual(idsBefore(makeKnown({ formerNames })), ['lumenworks']);
});

test('with no procurements kept, a change is told the ids of the payments alone', async () => {
  const plans = new PlanService(makePlanSources(await loadedPayments()));
  assert.deepEqual(await plans.rebuiltAfter((keptUnder) => Promise.resolve([...keptUnder])), ['acmewebsite']);
});
