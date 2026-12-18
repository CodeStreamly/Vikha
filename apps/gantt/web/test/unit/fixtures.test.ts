// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's factories in `test/fixtures.ts`: each one's defaults written out, a fresh object on every call, and an
 * override that changes only its field.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fee, makeEmail, makePayment, makePaymentLogEntry, makeShared } from '../fixtures.ts';
import { makeSignedInPerson } from '../signingIn.ts';
import { makeConnection, makeConsentAsk } from '../connecting.ts';

void test('an email is invented, at Acme', () => {
  assert.deepEqual([makeEmail(), makeEmail('pm')], ['dana@acme.example', 'pm@acme.example']);
});

void test('a payment is 1,000 EUR for the launch of acme, 200 EUR of it received at the NBU rate', () => {
  const payment = makePayment();
  assert.deepEqual(
    [payment.id, payment.project, payment.amount, payment.currency, payment.dueByContract, payment.invoices],
    ['PL-1', 'acme', 1000, 'EUR', '2026-12-28', []],
  );
  assert.deepEqual(payment.received, [{ date: '2026-12-02', amount: 200, rate: 1.07, rateSource: 'nbu' }]);
});

void test('a payment log entry is dev-1 receiving money at 10:00 on 3 Dec 2026, or the person named', () => {
  assert.deepEqual(makePaymentLogEntry(), {
    at: '2026-12-03T10:00',
    by: 'dev-1',
    action: 'receipt.add',
    summary: 'Received',
    comment: 'bank',
  });
  assert.equal(makePaymentLogEntry('pm-1').by, 'pm-1');
});

void test('a fee is a new referral fee of 300 USD paid once for one payment', () => {
  const cost = fee();
  assert.deepEqual(
    [cost.id, cost.kind, cost.amount, cost.currency, cost.billing, cost.payments, cost.owner],
    [null, 'fee', 300, 'USD', 'once', ['PL-044'], null],
  );
});

void test('the shared settings hold the design system defaults the tests start from', () => {
  const settings = makeShared();
  assert.deepEqual(
    [settings.blockedLimit, settings.horizonWeeks, settings.priorities, settings.depth, settings.jiraSync],
    [3, 6, { a: 90 }, 'milestones', 'read'],
  );
});

void test('each call is a fresh object, so a test that changes one leaves the next untouched', () => {
  assert.notEqual(makePayment().received, makePayment().received);
  assert.notEqual(makePaymentLogEntry(), makePaymentLogEntry());
  assert.notEqual(makeShared().boardFolded, makeShared().boardFolded);
  assert.notEqual(fee().payments, fee().payments);
});

void test('an override changes only its own field', () => {
  const payment = makePayment({ id: 'PL 1/x' });
  assert.deepEqual([payment.id, payment.project, payment.amount], ['PL 1/x', 'acme', 1000]);
});

void test('a person signed in is Dana, dev-1 in the team and its owner, and an override changes only its field', () => {
  assert.deepEqual(makeSignedInPerson(), {
    name: 'Dana Reyes',
    email: 'dana@acme.example',
    member: 'dev-1',
    role: 'owner',
  });
  assert.deepEqual(makeSignedInPerson({ member: null }), {
    name: 'Dana Reyes',
    email: 'dana@acme.example',
    member: null,
    role: 'owner',
  });
  assert.notEqual(makeSignedInPerson(), makeSignedInPerson());
});

void test('a connection is the Acme Agent connected at 09:00 on 3 Dec 2026, read only, never used', () => {
  assert.deepEqual(makeConnection(), {
    id: 'grant-1',
    name: 'Acme Agent',
    connectedAt: '2026-12-03T09:00:00.000Z',
    lastUsedAt: null,
    rights: 'read',
  });
  assert.deepEqual(
    [makeConnection({ rights: 'propose' }).rights, makeConnection({ rights: 'propose' }).id],
    ['propose', 'grant-1'],
  );
  assert.notEqual(makeConnection(), makeConnection());
});

void test('a consent ask is the Acme Agent asking for the copy at vikha.local, fresh on every call', () => {
  assert.deepEqual(makeConsentAsk(), { client: 'Acme Agent', workspaces: [{ id: 'copy', name: 'vikha.local' }] });
  assert.deepEqual(makeConsentAsk({ client: 'Lumen Bot' }).workspaces, [{ id: 'copy', name: 'vikha.local' }]);
  assert.notEqual(makeConsentAsk().workspaces, makeConsentAsk().workspaces);
});
