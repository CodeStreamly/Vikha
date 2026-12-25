// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's factories in `test/fixtures.ts`: each one's defaults written out, a fresh object on every call, and an
 * override that changes only its field.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fee, makeEmail, makePayment, makePaymentLogEntry, makeShared, makeSync } from '../fixtures.ts';
import { makeMatchOffer, makeRights, makeSignedInPerson, makeWorkspaceRow } from '../signingIn.ts';
import { makeConnection, makeConsentAsk } from '../connecting.ts';
import { makeAutomation, makeKeptSetup, makeWorkspaceChange, makeWorkspaceView } from '../settingUp.ts';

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
    [null, 'fee', 300, 'USD', 'once', ['PL-1'], null],
  );
});

void test('the pulls are of Acme’s own board, on Kyiv’s clock, none failed, or as changed', () => {
  const pulls = { source: 'Acme board', timezone: 'Europe/Kyiv' };
  assert.deepEqual([makeSync(), makeSync({ failure: 'busy' })], [pulls, { ...pulls, failure: 'busy' }]);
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
  const dana = { name: 'Dana Reyes', email: makeEmail(), picture: null, role: 'owner' };
  const rights = { role: 'owner', access: {}, state: 'active' };
  assert.deepEqual(
    [makeSignedInPerson(), makeSignedInPerson({ member: null }), makeRights({ role: 'member' })],
    [
      { ...dana, member: 'dev-1', rights },
      { ...dana, member: null, rights },
      { ...rights, role: 'member' },
    ],
  );
  assert.notEqual(makeSignedInPerson(), makeSignedInPerson());
});

void test('a connection is the Acme Agent connected at 09:00 on 3 Dec 2026, read only, never used, allowed by nobody', () => {
  assert.deepEqual(makeConnection(), {
    id: 'grant-1',
    name: 'Acme Agent',
    connectedAt: '2026-12-03T09:00:00.000Z',
    lastUsedAt: null,
    rights: 'read',
    allowedBy: null,
  });
  assert.deepEqual(
    [makeConnection({ rights: 'propose' }).rights, makeConnection({ rights: 'propose' }).id],
    ['propose', 'grant-1'],
  );
  assert.notEqual(makeConnection(), makeConnection());
});

void test('a consent ask is the Acme Agent asking a person of Acme and Lumen Works, the last open, fresh on every call', () => {
  const both = [
    { id: 'acme-1', name: 'Acme' },
    { id: 'lumen-1', name: 'Lumen Works' },
  ];
  assert.deepEqual(makeConsentAsk(), {
    client: 'Acme Agent',
    person: { name: 'Dana', email: 'dana@acme.example' },
    workspaces: both,
    workspace: 'lumen-1',
  });
  assert.deepEqual(makeConsentAsk({ client: 'Lumen Bot' }).workspaces, both);
  assert.notEqual(makeConsentAsk().workspaces, makeConsentAsk().workspaces);
});

void test('a workspace is Acme on its tracker with a token set, Kyiv’s time, Dana on the team; fresh each call', () => {
  const view = makeWorkspaceView();
  assert.deepEqual(
    [
      view.name,
      view.tracker.site,
      view.tracker.projects,
      view.tracker.tokenSet,
      view.calendar,
      view.timezone,
      view.team,
    ],
    [
      'Acme',
      'https://acme.example',
      ['ACME'],
      true,
      'time-off@acme.example',
      'Europe/Kyiv',
      [{ id: 'dev-1', name: 'Dana', email: 'dana@acme.example' }],
    ],
  );
  assert.deepEqual(
    [makeWorkspaceView({ name: 'Lumen Works' }).name, makeWorkspaceView().tracker.email],
    ['Lumen Works', 'pm@acme.example'],
  );
  assert.notEqual(makeWorkspaceView().team, makeWorkspaceView().team);
  assert.deepEqual([view.ai, view.automations, view.fixed], [null, [], []]);
});

void test('a save renames Acme to Lumen Works in Warsaw’s time, its tracker as it runs; an override changes its field', () => {
  const change = makeWorkspaceChange();
  assert.deepEqual(
    [change.name, change.timezone, change.token, change.tracker.site, change.tracker.prioritiesPage],
    ['Lumen Works', 'Europe/Warsaw', null, 'https://acme.example', '42'],
  );
  assert.deepEqual(makeWorkspaceChange({ token: 'token-2' }), { ...makeWorkspaceChange(), token: 'token-2' });
});

void test('the kept setup is euros, Poland, a year of log and Fireflies on; an automation a daily digest in the app', () => {
  assert.deepEqual(makeKeptSetup(), { currency: 'EUR', logKeep: '365', fireflies: { on: true } });
  assert.deepEqual(makeKeptSetup({ currency: 'USD' }).currency, 'USD');
  assert.deepEqual(
    [makeAutomation().trigger, makeAutomation().action, makeAutomation().channel, makeAutomation({ on: false }).on],
    ['daily', 'digest', 'inapp', false],
  );
  assert.notEqual(makeKeptSetup().fireflies, makeKeptSetup().fireflies);
});

void test('a match offer is Trackly’s Dana and Pat, nobody matched and asked; fresh each call, an override its field only', () => {
  const offer = makeMatchOffer();
  assert.deepEqual(
    [offer, offer === makeMatchOffer(), makeMatchOffer({ current: 'pm-1' })],
    [
      {
        tracker: 'Trackly',
        people: [
          { id: 'dev-1', name: 'Dana' },
          { id: 'pm-1', name: 'Pat' },
        ],
        current: null,
        asks: true,
      },
      false,
      { ...makeMatchOffer(), current: 'pm-1' },
    ],
  );
});

void test('a workspace row is Acme, open, entered by Dana as its owner, alone in it and in last on 7 December; fresh each call, an override its field only', () => {
  const row = makeWorkspaceRow();
  const names = { id: 'ws-1', name: 'Acme', logo: null };
  const comings = { person: null, members: 1, lastIn: '2026-12-07' };
  assert.deepEqual(
    [row, row === makeWorkspaceRow(), makeWorkspaceRow({ current: false })],
    [
      { ...names, ...comings, email: 'dana@acme.example', role: 'owner', url: null, current: true, expired: false },
      false,
      { ...makeWorkspaceRow(), current: false },
    ],
  );
});
