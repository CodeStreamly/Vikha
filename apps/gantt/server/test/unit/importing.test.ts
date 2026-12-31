// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The import of the payments file at its edges: a row that says almost nothing, money received with no amount to
 * read a rate from, a currency the file has no planning rate for, and a file with no payments at all.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { addedId } from '../../src/domain/addingPayment.ts';
import { imported } from '../../src/domain/importing.ts';
import { makeUnique } from '../openPayments.ts';
import { makeMilestone } from '../planning.ts';
import { importedDoc } from '../support.ts';

test('a row that names only its id is kept with every default and both gaps said', () => {
  const got = importedDoc({ payments: [{ id: 'PL-7' }] });
  assert.deepEqual(got.payments, [
    {
      id: 'PL-7',
      project: null,
      label: '',
      title: 'PL-7',
      epic: null,
      task: null,
      termsDays: 0,
      trigger: 'after',
      amount: { minor: 0, currency: 'USD' },
      dueByContract: null,
      invoices: [],
      received: [],
      log: [],
    },
  ]);
  assert.deepEqual(got.gaps, [
    'PL-7: no project of the plan matches «None»; kept without a project',
    'PL-7: no date by contract; no invoice date either; kept without a date',
  ]);
});

test('a client that matches no project of the plan labels the payment and places it nowhere', () => {
  const [payment] = importedDoc({ payments: [{ id: 'PL-8', client: 'Zeta Labs' }] }).payments;
  assert.deepEqual([payment?.project, payment?.label], [null, 'Zeta Labs']);
});

test('a row that names no project goes by its client, whose name may be longer or shorter than the project’s', () => {
  const clients = ['Acme — Website Ltd', ' ACME ', 'Website', ' '];
  const { payments } = importedDoc({ payments: clients.map((client, at) => ({ id: `PL-${String(at)}`, client })) });
  assert.deepEqual(
    payments.map(({ project }) => project),
    ['acmewebsite', 'acmewebsite', null, null],
  );
});

test('#816 AC4: a row that names its milestone or its task by a key it had is placed in that one’s project', () => {
  const items = [
    makeMilestone({ key: 'VH-1', formerKeys: ['CODE-1'], project: 'harbor' }),
    makeMilestone({ key: 'CODE-2', project: 'pier' }),
    makeMilestone({ key: 'VH-2', formerKeys: ['CODE-2'], project: 'harbor' }),
  ];
  const payments = [
    { id: 'PL-1', milestone_epic: 'CODE-1' },
    { id: 'PL-2', invoice_task: 'CODE-1' },
    { id: 'PL-3', invoice_task: 'CODE-2' },
  ];
  assert.deepEqual(
    imported({ payments }, { items, projects: [] }).payments.map(({ project }) => project),
    ['harbor', 'harbor', 'pier'],
  );
});

test('money in a currency with no planning rate is counted one to one, has no rate, and is ordered by day', () => {
  const invoices = [
    { date: '2026-12-20', received_usd: 40 },
    { date: '2026-12-05', received_usd: 60 },
    { date: '2026-12-01', amount: 100 },
  ];
  const [payment] = importedDoc({ payments: [{ id: 'PL-9', currency: 'GBP', invoices }] }).payments;
  assert.deepEqual(
    [payment?.received, payment?.invoices, payment?.dueByContract],
    [
      [
        { date: '2026-12-05', amount: { minor: 6000, currency: 'GBP' }, rate: null },
        { date: '2026-12-20', amount: { minor: 4000, currency: 'GBP' }, rate: null },
      ],
      [
        { number: '', date: '2026-12-20', amount: { minor: 0, currency: 'GBP' } },
        { number: '', date: '2026-12-05', amount: { minor: 0, currency: 'GBP' } },
        { number: '', date: '2026-12-01', amount: { minor: 10000, currency: 'GBP' } },
      ],
      '2026-12-01',
    ],
  );
});

test('dollars received on a dollar payment with no invoice amount are kept as received, with no rate', () => {
  const invoices = [{ date: '2026-12-03', received_usd: 75 }];
  const [payment] = importedDoc({ payments: [{ id: 'PL-10', invoices }] }).payments;
  assert.deepEqual(payment?.received, [{ date: '2026-12-03', amount: { minor: 7500, currency: 'USD' } }]);
});

test('a file with no payments imports none and says nothing is missing', () => {
  assert.deepEqual(importedDoc({}), { payments: [], rates: { USD: 1 }, paidShare: 0.95, gaps: [] });
});

test('#564: a row under an id Vikha gives to a payment added in it is not imported, and it is said', () => {
  const id = addedId(makeUnique());
  const got = importedDoc({ payments: [{ id }, { id: 'PL-9' }] });
  assert.deepEqual(
    [got.payments.map((payment) => payment.id), got.gaps[0]],
    [['PL-9'], `${id}: an id Vikha gives only to a payment added in it; not imported`],
  );
});
