// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Payments: imported from the PM's file as written, placed on the plan with every gap named, never guessed.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import type { Imported } from '../../src/domain/importing.ts';
import { place, shown, type Attached } from '../../src/domain/placing.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import type { RawPayment, RawPaymentsDoc } from '../../src/domain/raw.ts';
import type { StoredPayment } from '../../src/domain/stored.ts';
import { parsed, PAYMENTS } from '../../src/infrastructure/parse.ts';
import { importedDoc, paymentsDoc, sources, storedPayment } from '../support.ts';

/** The payments placed on the fixtures' plan, with the settings `got` was imported with. */
function attach(payments: readonly StoredPayment[], got: Imported): Attached {
  const finance = { reporting: 'USD', rates: got.rates, paidShare: got.paidShare, since: '2026-12-01T10:00' };
  return place(payments, finance, buildPlan(sources()));
}

/** The fixtures' payments file with one row changed. */
function docWith(index: number, change: (row: RawPayment) => RawPayment): RawPaymentsDoc {
  const doc = paymentsDoc();
  return { ...doc, payments: (doc.payments ?? []).map((row, at) => (at === index ? change(row) : row)) };
}

/** The first invoice of a row changed. */
function firstInvoice(row: RawPayment, over: object): RawPayment {
  const [first, ...rest] = row.invoices ?? [];
  return { ...row, invoices: [{ ...first, ...over }, ...rest] };
}

test('the import keeps the settings and every payment but the cancelled', () => {
  const got = importedDoc();
  assert.deepEqual([got.rates, got.paidShare], [{ USD: 1, EUR: 1.2 }, 0.95]);
  assert.deepEqual(
    got.payments.map((p) => p.id),
    ['PL-1', 'PL-2', 'PL-3', 'PL-5'],
  );
});

test('a milestone payment is joined to Jira', () => {
  const p = storedPayment('PL-1');
  assert.deepEqual([p.project, p.epic, p.task, p.trigger], ['acmewebsite', 'AC-2', 'AC-5', 'after']);
  assert.deepEqual([p.amount, p.dueByContract, p.termsDays], [moneyOf(1000, 'EUR'), '2026-12-28', 10]);
  assert.deepEqual(p.invoices, [{ number: 'A-1', date: '2026-12-01', amount: moneyOf(1000, 'EUR') }]);
  assert.deepEqual(p.received, [
    { date: '2026-12-02', amount: moneyOf(1000, 'EUR'), rate: 1.15, rateSource: 'manual' },
  ]);
});

test('an invoice is drawn by its number, which a receipt names it by; one with no number, or a number taken, by its place', () => {
  const got = importedDoc();
  const [invoice] = storedPayment('PL-1', got).invoices;
  assert.ok(invoice);
  const invoices = ['A-1', '', 'A-1', 'A-2'].map((number) => ({ ...invoice, number }));
  const [drawn] = attach([{ ...storedPayment('PL-1', got), invoices }], got).payments;
  const told = { date: '2026-12-01', amount: 1000 };
  assert.deepEqual(drawn?.invoices, [
    { id: 'A-1', number: 'A-1', ...told },
    { id: '#2', number: null, ...told },
    { id: '#3', number: 'A-1', ...told },
    { id: 'A-2', number: 'A-2', ...told },
  ]);
});

test('a payment on start is a prepayment', () => {
  assert.equal(storedPayment('PL-2').trigger, 'before');
});

test('a part-paid invoice counts the part the dollars cover', () => {
  const got = importedDoc(docWith(0, (row) => firstInvoice(row, { status: 'issued' })));
  assert.deepEqual(storedPayment('PL-1', got).received, [
    { date: '2026-12-02', amount: moneyOf(958.33, 'EUR'), rate: 1.2, rateSource: 'manual' },
  ]);
});

test('money in another currency has no rate', () => {
  const got = importedDoc();
  assert.deepEqual(storedPayment('PL-2', got).received, [
    { date: '2026-11-01', amount: moneyOf(508.33, 'EUR'), rate: null },
  ]);
  assert.ok(got.gaps.includes('PL-2: money received in 2026-11 has no day; shown on the 1st'));
});

test('an unmatched payment is kept without a project and not shown', () => {
  const got = importedDoc();
  assert.deepEqual([storedPayment('PL-3', got).project, storedPayment('PL-3', got).label], [null, 'Unknown']);
  assert.ok(got.gaps.includes('PL-3: no project of the plan matches «Unknown»; kept without a project'));
  assert.ok(!attach(got.payments, got).payments.some((p) => p.id === 'PL-3'));
});

test('placing drops what Jira does not have and says so', () => {
  const got = importedDoc();
  const attached = attach(got.payments, got);
  const p5 = attached.payments.find((p) => p.id === 'PL-5');
  assert.deepEqual([p5?.epic, p5?.dueByContract, p5?.log], [null, '2026-03-05', undefined]);
  assert.ok(attached.gaps.includes('PL-5: AC-999 is not among the tasks'));
  assert.ok(attached.gaps.includes('PL-3: no project of the plan for «Unknown»; listed as not on the chart'));
  assert.deepEqual(attached.unplaced, [
    {
      id: 'PL-3',
      label: 'Unknown',
      title: 'Lost',
      amount: 1,
      currency: 'USD',
      dueByContract: '2026-01-01',
      received: [],
      reason: 'noProject',
    },
  ]);
  assert.deepEqual(attached.finance, { reporting: 'USD', rates: { USD: 1, EUR: 1.2 }, paidShare: 0.95 });
});

test('money in the reporting currency needs no rate', () => {
  const got = importedDoc();
  const p5 = attach(got.payments, got).payments.find((p) => p.id === 'PL-5');
  assert.deepEqual(p5?.received, [{ date: '2026-03-20', amount: 100 }]);
});

test('money with no day and no period is named and left out', () => {
  const got = importedDoc(docWith(1, (row) => firstInvoice(row, { period: null })));
  assert.deepEqual(storedPayment('PL-2', got).received, []);
  assert.ok(got.gaps.includes('PL-2: money received with no day and no period; not shown'));
});

test('a payment with no date at all is kept and listed apart', () => {
  const got = importedDoc(docWith(4, (row) => ({ ...row, invoices: [] })));
  assert.equal(storedPayment('PL-5', got).dueByContract, null);
  assert.ok(got.gaps.includes('PL-5: no date by contract; no invoice date either; kept without a date'));
  const attached = attach(got.payments, got);
  assert.ok(!attached.payments.some((p) => p.id === 'PL-5'));
  assert.deepEqual(
    attached.unplaced.map((u) => [u.id, u.reason]),
    [
      ['PL-3', 'noProject'],
      ['PL-5', 'noDate'],
    ],
  );
  assert.ok(attached.gaps.includes('PL-5: no date; listed as not on the chart'));
});

test('a payment whose project left the plan is listed apart without naming it', () => {
  const got = importedDoc();
  const [listed] = attach([{ ...storedPayment('PL-1', got), project: 'dropped' }], got).unplaced;
  assert.deepEqual([listed?.reason, listed?.project, listed?.log], ['noProject', undefined, undefined]);
});

test('a payment with no date by contract takes its first invoice day', () => {
  const got = importedDoc();
  assert.equal(storedPayment('PL-5', got).dueByContract, '2026-03-05');
  assert.ok(got.gaps.includes("PL-5: no date by contract; the first invoice's date is used"));
});

test('a row that names no project is found by its client', () => {
  const got = importedDoc(docWith(1, (row) => ({ ...row, project: ' ' })));
  assert.equal(storedPayment('PL-2', got).project, 'acmewebsite');
});

test('a row that names no project and hangs on a task is on the task’s project, whoever its client is', () => {
  const got = importedDoc(docWith(0, (row) => ({ ...row, project: ' ', client: 'Nobody' })));
  assert.equal(storedPayment('PL-1', got).project, 'acmewebsite');
});

test('a monthly fee is due by its contract date, not by the milestone', () => {
  const got = importedDoc(docWith(0, (row) => ({ ...row, trigger: 'monthly' })));
  const p = storedPayment('PL-1', got);
  assert.deepEqual([p.epic, p.task, p.dueByContract, p.trigger], [null, 'AC-5', '2026-12-28', 'after']);
});

test.each([0, -5])('a payment of %d is not a receivable', (minor) => {
  const got = importedDoc();
  const zero = { ...storedPayment('PL-5', got), amount: { minor, currency: 'USD' }, received: [] };
  const attached = attach([zero], got);
  assert.deepEqual([attached.payments, attached.unplaced], [[], []]);
  assert.deepEqual(attached.gaps, ['PL-5: nothing to receive (amount 0 or less); not shown']);
});

test('a payment of nothing does not hide the payments after it', () => {
  const got = importedDoc();
  const zero = { ...storedPayment('PL-5', got), id: 'PL-0', amount: moneyOf(0, 'USD'), received: [] };
  assert.deepEqual(
    attach([zero, storedPayment('PL-5', got)], got).payments.map((p) => p.id),
    ['PL-5'],
  );
});

test.each(['Referrals, fees', 'referrals', ' Referrals '])('a row filed under %j is money we pay', (label) => {
  const doc = paymentsDoc();
  const first = doc.payments?.[0];
  const row = { ...first, id: 'PL-9', client: label, project: label };
  const got = importedDoc({ ...doc, payments: [row] });
  assert.deepEqual([got.payments, got.gaps], [[], ['PL-9: a referral fee we pay, not a receivable; not imported']]);
});

test('a file without rates plans in dollars at one to one', () => {
  const got = importedDoc({ payments: [] });
  assert.deepEqual([got.rates, got.paidShare], [{ USD: 1 }, 0.95]);
});

test('a payment names its invoice task under the key invoice_task or the older jira_invoice', () => {
  const tasks = ['invoice_task', 'jira_invoice'].map(
    (key) => parsed(PAYMENTS, JSON.stringify({ payments: [{ id: 'p-1', [key]: 'AC-9' }] })).payments?.[0]?.invoice_task,
  );
  assert.deepEqual(tasks, ['AC-9', 'AC-9']);
});

test('a payment drawn without a project names none, and drops the tasks the chart lacks', () => {
  const lost = { ...storedPayment('PL-3'), epic: 'AC-404', task: 'AC-405' };
  assert.deepEqual(shown(lost, new Map()), {
    id: 'PL-3',
    project: '',
    title: 'Lost',
    epic: null,
    task: null,
    amount: 1,
    currency: 'USD',
    dueByContract: '2026-01-01',
    termsDays: 0,
    trigger: 'after',
    invoices: [],
    received: [],
  });
});
