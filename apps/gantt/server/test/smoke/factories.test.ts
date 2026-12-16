// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `test/factories.ts`: each one's defaults written out, a fresh object on every call, an override
 * that changes only its field, and the Jira shapes passing the parser the real answers pass.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import { ITEM } from '../../src/infrastructure/parse.ts';
import {
  makeChange,
  makeEmail,
  makeFields,
  makeInvoicedReceipt,
  makeLogEntry,
  makeMember,
  makeReceipt,
  makeRequest,
  makeStoredFee,
  makeStoredTool,
  makeTimeOff,
} from '../factories.ts';

test('an email is invented, at Acme', () => {
  assert.deepEqual([makeEmail(), makeEmail('pm')], ['dana@acme.example', 'pm@acme.example']);
});

test('a member is Dana, full time, never away', () => {
  assert.deepEqual(makeMember(), { id: 'dev-1', name: 'Dana', weekHours: 40, aliases: [], email: '', away: [] });
});

test('a time off is one whole day that names Danka', () => {
  assert.deepEqual(makeTimeOff(), {
    summary: 'Vacation — Danka',
    first: '2026-12-02',
    last: '2026-12-02',
    creator: '',
    hours: null,
  });
});

test('a log entry is a change of Dana with its action and no comment', () => {
  assert.deepEqual(makeLogEntry('cost.add'), {
    at: '2026-12-03T14:05',
    by: 'dev-1',
    action: 'cost.add',
    summary: 'Received',
    comment: '',
  });
});

test('the receipts are of euros, by hand and against an invoice at the NBU rate', () => {
  assert.deepEqual(
    [makeReceipt(), makeInvoicedReceipt()],
    [
      { date: '2026-12-02', amount: moneyOf(1000, 'EUR'), rate: 1.15, rateSource: 'manual' },
      { date: '2026-12-03', amount: moneyOf(150.5, 'EUR'), invoice: 'A-1', rate: 1.0749, rateSource: 'nbu' },
    ],
  );
});

test('a tool is a monthly plan of 30 USD for three seats of project alpha through 2026', () => {
  const tool = makeStoredTool();
  assert.deepEqual(
    [tool.kind, tool.billing, tool.amount, tool.seats, tool.project, tool.from, tool.to, tool.owner],
    ['tool', 'month', moneyOf(30, 'USD'), 3, 'alpha', '2026-01-01', '2026-12-31', null],
  );
});

test("a fee is 300 EUR paid once by Dana for the fixtures' first payment, at the NBU rate", () => {
  const fee = makeStoredFee();
  assert.deepEqual(
    [fee.kind, fee.billing, fee.amount, fee.payments, fee.owner, fee.rate, fee.rateSource, fee.seats, fee.to],
    ['fee', 'once', moneyOf(300, 'EUR'), ['PL-1'], 'dev-1', 1.08, 'nbu', null, null],
  );
});

test('a request is a GET with no headers and five seconds to answer', () => {
  assert.deepEqual(makeRequest('http://127.0.0.1:1/a'), {
    method: 'GET',
    url: 'http://127.0.0.1:1/a',
    headers: {},
    timeout: 5,
  });
});

test('a Jira item made of the factories passes the parser of real answers unchanged', () => {
  const item = { key: 'AC-1', fields: makeFields(), changelog: { histories: [{ items: [makeChange()] }] } };
  assert.deepEqual(ITEM.parse(item), item);
  assert.deepEqual(
    [
      item.fields.summary,
      item.fields.status?.name,
      item.fields.duedate,
      item.changelog.histories[0]?.items[0]?.toString,
    ],
    ['Launch', 'In Progress', '2026-12-04', 'Done'],
  );
});

test('each call is a fresh object, so a test that changes one leaves the next untouched', () => {
  const first = makeMember();
  assert.notEqual(makeMember(), first);
  assert.notEqual(makeMember().aliases, first.aliases);
  assert.notEqual(makeStoredFee().payments, makeStoredFee().payments);
});

test('an override changes only its own field', () => {
  const half = makeTimeOff({ hours: 2 });
  assert.deepEqual(
    [half.hours, half.summary, half.first, half.last],
    [2, 'Vacation — Danka', '2026-12-02', '2026-12-02'],
  );
});
