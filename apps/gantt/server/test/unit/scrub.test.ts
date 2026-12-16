// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Nothing of money, secrets or emails leaves in an error report: each is replaced by its marker.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { scrub, scrubbedContext } from '../../src/application/scrub.ts';
import { makeEmail } from '../factories.ts';

test.each([
  ['Paid $1,200.50 today', 'Paid [money] today'],
  ['got 1200 USD back', 'got [money] back'],
  ['EUR 300 due', '[money] due'],
  ['1 200,50 \u0433\u0440\u043d paid', '[money] paid'],
  ['300 hrn', '[money]'],
  ['5 €', '[money]'],
  ['Authorization: Bearer abc.def', 'Authorization: [secret]'],
  ['header Authorization=Basic dXNlcjpw', 'header Authorization=[secret]'],
  ['sent Bearer xyz', 'sent Bearer [secret]'],
  ['token=abc123&page=1', 'token=[secret]&page=1'],
  ['{"password": "hunter2"}', '{"password": "[secret]"}'],
  ['api_key: XYZ', 'api_key: [secret]'],
  ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig', 'jwt [secret]'],
  ['key 0123456789abcdef0123456789abcdef end', 'key [secret] end'],
  [`mail ${makeEmail()} now`, 'mail [email] now'],
])('%j is replaced', (text, expected) => {
  assert.equal(scrub(text), expected);
});

test.each([
  'File "/Users/dev/Projects/Vikha/apps/gantt/server/src/interface/http.ts", line 12, in answer',
  'PL-1 has 3 receipts on 2026-12-03',
  'HTTP 502 for AC-12',
  'a_fee_with_its_payments_and_log_kept_changed_and_removed',
])('%j is kept', (text) => {
  assert.equal(scrub(text), text);
});

/** A request's context as a log line carries it: an id, an amount, a session token, a path and an email in a note. */
function makeLoggedContext(): Record<string, string> {
  return {
    request_id: '0123456789abcdef0123456789abcdef',
    amount: '1200',
    session_token: 'abc',
    path: '/api/payments/PL-1',
    note: `from ${makeEmail()}`,
  };
}

test('a context loses money and secrets by key and keeps the request id', () => {
  assert.deepEqual(scrubbedContext(makeLoggedContext()), {
    request_id: '0123456789abcdef0123456789abcdef',
    amount: '[money]',
    session_token: '[secret]',
    path: '/api/payments/PL-1',
    note: 'from [email]',
  });
});
