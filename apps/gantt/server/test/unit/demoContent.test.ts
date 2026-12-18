// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo's invented studio beyond its tasks: its team, payments, procurements and members, dated from the day the
 * demo was made (here 2026-12-18), each in the shape its use case takes and consistent with the tracker's tasks.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { RawPayment } from '../../src/domain/raw.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { studioTasks } from '../../src/infrastructure/demo/tracker.ts';
import { parsed, PAYMENTS } from '../../src/infrastructure/parse.ts';

const MADE = '2026-12-18';

test("the team's time off is dated from the day the demo was made; the PM's seat has no hours of its own", () => {
  const people = STUDIO.team(MADE).person ?? [];
  assert.deepEqual(
    people.map((person) => [person.account, person.week_hours, person.away]),
    [
      ['acct-pm', undefined, undefined],
      ['acct-nadia', 40, ['2026-12-30..2027-01-03']],
      ['acct-omar', 32, ['2026-11-28..2026-11-30']],
      ['acct-lee', 40, ['2027-01-15..2027-01-26']],
      ['acct-sofia', 40, ['2026-12-21..2026-12-21']],
      ['acct-theo', 24, undefined],
    ],
  );
  assert.equal(STUDIO.seat, 'acct-pm');
});

test("the payments pass the payments file's own check unchanged, one of them late and unpaid", () => {
  const doc = STUDIO.payments(MADE);
  const late = doc.payments?.find((payment) => payment.id === 'PAY-2');
  const checked: unknown = JSON.parse(JSON.stringify(parsed(PAYMENTS, JSON.stringify(doc))));
  assert.deepEqual(checked, doc);
  assert.deepEqual(
    [doc.settings, late?.due_by_contract, late?.invoices?.[0]],
    [
      { rates_to_usd: { USD: 1, EUR: 1.08, GBP: 1.27 }, paid_when_received_share: 0.95 },
      '2026-12-12',
      { no: 'INV-102', date: '2026-11-28', period: '2026-11', amount: 3000, currency: 'EUR', status: 'sent' },
    ],
  );
});

/** The payment with this id, made on MADE. */
function paymentOf(id: string): RawPayment | undefined {
  return STUDIO.payments(MADE).payments?.find((payment) => payment.id === id);
}

test('a paid advance reads as the payments file writes it: due at the start, its invoice paid in dollars', () => {
  assert.deepEqual(paymentOf('PAY-1'), {
    id: 'PAY-1',
    client: 'Acme',
    project: 'Acme — Website',
    what: 'Advance',
    trigger: 'start',
    terms_days: 0,
    amount: 4000,
    currency: 'EUR',
    due_by_contract: '2026-11-03',
    invoices: [
      {
        no: 'INV-101',
        date: '2026-11-03',
        period: '2026-11',
        amount_usd: 4320,
        status: 'paid',
        received_usd: 4320,
        paid_on: '2026-11-08',
      },
    ],
  });
});

test('a milestone payment names its epic and terms, and its invoice task only when it has one', () => {
  assert.deepEqual(
    [paymentOf('PAY-3')?.invoice_task, paymentOf('PAY-8')],
    [
      'DEMO-17',
      {
        id: 'PAY-8',
        client: 'Lumen Works',
        project: 'Lumen Works — Mobile app',
        what: 'Store release',
        trigger: 'milestone',
        milestone_epic: 'DEMO-29',
        terms_days: 30,
        amount: 6000,
        currency: 'USD',
        due_by_contract: '2027-03-18',
      },
    ],
  );
});

test("every milestone and invoice task a payment names is one of the tracker's tasks", () => {
  const keys = new Set(studioTasks().tasks.map((row) => row.key));
  const named = (STUDIO.payments(MADE).payments ?? []).flatMap((payment) => [
    payment.milestone_epic,
    payment.invoice_task,
  ]);
  const missing = named.filter((key): key is string => typeof key === 'string' && !keys.has(key));
  assert.deepEqual(missing, []);
});

test('the procurements are dated from the day the demo was made, and the referral fee names the payment it was for', () => {
  const costs = STUDIO.costs(MADE);
  assert.deepEqual(
    costs.map((cost) => [cost.kind, cost.billing, cost.from, cost.to, cost.payments]),
    [
      ['tool', 'month', '2026-09-19', null, undefined],
      ['tool', 'month', '2026-11-18', null, undefined],
      ['tool', 'year', '2026-08-20', null, undefined],
      ['tool', 'month', '2026-10-09', '2026-12-08', undefined],
      ['contractor', 'once', '2026-12-08', null, undefined],
      ['contractor', 'once', '2026-12-26', null, undefined],
      ['fee', 'once', '2026-10-24', null, ['PAY-6']],
    ],
  );
});

test('the money received on the late design payment is half of it, in euros, three days before the demo', () => {
  assert.deepEqual(STUDIO.receipts(MADE), [
    { payment: 'PAY-2', date: '2026-12-15', amount: 1500, rate: 1.08, rateSource: 'manual' },
  ]);
});

test("each member is a person of the team, under the team's own email", () => {
  const emails = new Map((STUDIO.team(MADE).person ?? []).map((person) => [person.account, person.email]));
  const members = STUDIO.members();
  assert.deepEqual(
    members.map((member) => [member.email, emails.get(member.person), member.role, member.projects]),
    [
      ['nadia@studio.example', 'nadia@studio.example', 'manager', null],
      [
        'omar@studio.example',
        'omar@studio.example',
        'member',
        ['Lumen Works — Mobile app', 'Northwind — Data platform'],
      ],
    ],
  );
});
