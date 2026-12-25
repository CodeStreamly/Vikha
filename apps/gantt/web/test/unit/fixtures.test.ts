// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's factories: what each one types (its fixed defaults and its references) written out, everything else drawn
 * by the seeded generator, a fresh object on every call, and an override that changes only its field.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameUnderTwoSeeds } from '@vikha/domain/testing';
import {
  fee,
  makeEmail,
  makePayment,
  makePaymentLogEntry,
  makeShared,
  makeSync,
  plan,
  serverUpdates,
} from '../fixtures.ts';

/** The first email drawn in each test that asks for it. */
const firstEmails = new Set<string>();

/** The first email drawn in this test is the first one drawn in every other. */
function assertSameFirstEmail(): void {
  firstEmails.add(makeEmail());
  assert.equal(firstEmails.size, 1);
}

void test('AC2: a value drawn first in a test is drawn first in the next one too', () => {
  assertSameFirstEmail();
});

void test('AC2: whichever of the two tests runs first', () => {
  assertSameFirstEmail();
});

void test('AC1, AC5: makeEmail types nothing; a person the test names has their email at the workspace’s domain', () => {
  assert.deepEqual(
    sameUnderTwoSeeds(() => [makeEmail(), makeEmail('pm')]),
    { 1: 'pm@acme.example' },
  );
});

void test('AC1, AC5: makePayment types its project, its words and its terms', () => {
  assert.deepEqual(sameUnderTwoSeeds(makePayment), {
    project: 'p1',
    title: 'Launch',
    epic: null,
    task: null,
    currency: 'EUR',
    termsDays: 10,
    invoices: [],
    'received.0.rate': 1.07,
    'received.0.rateSource': 'nbu',
  });
});

void test('a payment is received in part, before the day it is due by contract', () => {
  const { amount, dueByContract, received } = makePayment();
  assert.deepEqual(
    received.map((receipt) => [receipt.amount < (amount ?? 0), receipt.date < (dueByContract ?? '')]),
    [[true, true]],
  );
});

void test('AC1, AC5: makePaymentLogEntry types who received and the words, dev-1 unless the test names another', () => {
  const words = { action: 'receipt.add', summary: 'Received', comment: 'bank' };
  assert.deepEqual(sameUnderTwoSeeds(makePaymentLogEntry), { by: 'dev-1', ...words });
  assert.equal(makePaymentLogEntry('pm-1').by, 'pm-1');
});

void test('AC1, AC5: fee types a new referral fee in dollars paid once, of no project and nobody', () => {
  assert.deepEqual(sameUnderTwoSeeds(fee), {
    ...{ id: null, kind: 'fee', title: 'Referral fee', vendor: '', project: null, currency: 'USD', billing: 'once' },
    ...{ to: null, seats: null, owner: null, note: '', log: [] },
  });
});

void test('AC1, AC5: plan types its tasks, open and unplanned, their address, and nothing else on it', () => {
  assert.deepEqual(
    sameUnderTwoSeeds(() => plan(['DEMO-1'])),
    {
      ...{ jiraBase: 'https://example.atlassian.net/browse/', people: [], timeOff: [], projects: [] },
      ...{ 'items.0.key': 'DEMO-1', 'items.0.title': 'DEMO-1', 'items.0.type': 'task', 'items.0.project': 'p1' },
      ...{ 'items.0.parent': null, 'items.0.epic': null, 'items.0.start': null, 'items.0.due': null },
      ...{ 'items.0.status': 'To Do', 'items.0.cat': 'todo', 'items.0.assignee': null, 'items.0.estimate': null },
      ...{ 'items.0.spent': null, 'items.0.closed': null, 'items.0.blocks': [], 'items.0.history': [] },
    },
  );
  assert.deepEqual(
    plan().items.map(({ key }) => key),
    ['DEMO-1', 'DEMO-2'],
  );
});

void test('a plan is of the day it was pulled, its tasks made before it and its history started before them', () => {
  const { historyStart, items, today, asOf, paymentsAsOf } = plan(['DEMO-1']);
  assert.deepEqual(
    items.map(({ created }) => [historyStart < created, created < today]),
    [[true, true]],
  );
  assert.deepEqual([asOf, paymentsAsOf], [`${today}T19:40`, `${today}T19:41`]);
});

void test('AC1, AC5: serverUpdates types 1.4.0 with the button and 1.5.0 newer, no update and no problem', () => {
  assert.deepEqual(sameUnderTwoSeeds(serverUpdates), {
    ...{ current: '1.4.0', build: 'abc1234', notesUrl: 'https://example.test/notes/1.4.0', by: 'button' },
    ...{ 'latest.version': '1.5.0', 'latest.notesUrl': 'https://example.test/notes/1.5.0' },
    ...{ guideUrl: 'https://example.test/guide', update: null, 'night.locked': false, 'night.last': null },
    ...{ 'night.on': true, problem: null },
  });
});

void test('the pulls are of Acme’s own board, on Kyiv’s clock, none failed, or as changed', () => {
  const pulls = { source: 'Acme board', timezone: 'Europe/Kyiv' };
  assert.deepEqual([makeSync(), makeSync({ failure: 'busy' })], [pulls, { ...pulls, failure: 'busy' }]);
});

void test('AC1, AC5: makeShared types every setting, with nothing of an invented kind among them', () => {
  assert.deepEqual(sameUnderTwoSeeds(makeShared), {
    ...{ blockedLimit: 3, horizonWeeks: 6, emptyMonths: 'show', emptyProjects: 'show', hiddenMoney: 'count' },
    ...{ hiddenProjects: [], hiddenPeople: [], peopleOrder: [], 'priorities.a': 90, 'people.p.hours': 100 },
    ...{ deadlines: {}, loadUnder: 70, loadOver: 100, labelW: null, colW: {}, rail: false, summary: true },
    ...{ hoursMissing: 50, chainRoot: 'requirement', newWork: 'line', clientHours: 'hide', chainWarn: 3 },
    ...{ digest: 'off', weekends: 'show', jiraSync: 'read', sideW: null, panes: {}, tz: null, jiraRank: {} },
    ...{ 'boardFolded.project': [], 'boardFolded.person': [], 'boardFolded.priority': [] },
    ...{ boardCols: [], boardBacklog: false, boardSubs: false, depth: 'milestones' },
  });
});

void test('each call is a fresh object, so a test that changes one leaves the next untouched', () => {
  assert.notEqual(makePayment().received, makePayment().received);
  assert.notEqual(makePaymentLogEntry(), makePaymentLogEntry());
  assert.notEqual(makeShared().boardFolded, makeShared().boardFolded);
  assert.notEqual(fee().payments, fee().payments);
  assert.notEqual(plan().items, plan().items);
  assert.notEqual(serverUpdates().night, serverUpdates().night);
});

void test('an override changes only its own field', () => {
  const typed = sameUnderTwoSeeds(makePayment);
  assert.deepEqual(
    sameUnderTwoSeeds(() => makePayment({ id: 'PL 1/x' })),
    { ...typed, id: 'PL 1/x' },
  );
});
