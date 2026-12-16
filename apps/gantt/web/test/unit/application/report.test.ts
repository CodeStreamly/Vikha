// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a report of an error holds when it leaves the page: money, secrets, Authorization values and emails scrubbed.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorReport, scrub } from '../../../src/application/report.ts';
import { makeEmail } from '../../fixtures.ts';

/** Texts and what is left of each once scrubbed. */
const SCRUBBED: [string, string, string][] = [
  ['a dollar amount', 'paid $1,200.50 today', 'paid [money] today'],
  ['a euro amount', 'fee €300', 'fee [money]'],
  ['a one-digit amount', 'tip $5', 'tip [money]'],
  ['an amount before its code', 'got 1200 USD back', 'got [money] back'],
  ['an amount after its code', 'owes EUR 300.25', 'owes [money]'],
  ['a bearer token', 'Bearer abc.def-123', 'Bearer [secret]'],
  ['an Authorization header', 'Authorization: Basic dXNlcjpwYXNz', 'Authorization: [secret]'],
  ['an authorization field in JSON', '{"authorization": "Token x1"}', '{"authorization": [secret]}'],
  ['a JWT', 'jwt eyJhbGc.eyJzdWI.sig_1-x here', 'jwt [secret] here'],
  ['a token in a query', '/api?token=abc123&x=1', '/api?token=[secret]&x=1'],
  ['an api key', 'api_key: "k-9"', 'api_key: "[secret]"'],
  ['a password', 'password=hunter2', 'password=[secret]'],
  ['a client secret', 'client_secret=s3', 'client_secret=[secret]'],
  ['an email', `from ${makeEmail()}`, 'from [email]'],
  ['a long hex run', 'id 0123456789abcdef0123456789abcdef!', 'id [secret]!'],
  ['a long base64 run', 'k QWxhZGRpbjpvcGVuIHNlc2FtZTEyMzQ1Njc4OTA= end', 'k [secret] end'],
];

/** Texts scrubbing leaves as they are. */
const KEPT: [string, string][] = [
  ['a plain message', 'the plan could not be read'],
  ['a count with no currency', 'HTTP 502 after 3 tries'],
  ['a long word with no digit', 'refreshThePlanFromTheServerAndDrawItAgain'],
  ['a stack line', 'at open (http://127.0.0.1:8080/host.js:12:5)'],
];

for (const [what, text, expected] of SCRUBBED) {
  void test(`scrubs ${what}`, () => {
    assert.equal(scrub(text), expected);
  });
}

for (const [what, text] of KEPT) {
  void test(`keeps ${what}`, () => {
    assert.equal(scrub(text), text);
  });
}

void test('a report carries the scrubbed name, message, stack and context of an Error', () => {
  const error = new TypeError('no rate for €40');
  error.stack = 'TypeError: no rate for €40\n    at rate (host.js:1:1)';
  assert.deepEqual(errorReport(error, { user: 'dana@acme.example', action: 'rate' }), {
    error: {
      name: 'TypeError',
      message: 'no rate for [money]',
      stack: 'TypeError: no rate for [money]\n    at rate (host.js:1:1)',
    },
    context: { user: '[email]', action: 'rate' },
  });
});

void test('a thrown value that is no Error is reported as its text, with no stack', () => {
  assert.deepEqual(errorReport('token=abc', {}), {
    error: { name: 'NonError', message: 'token=[secret]', stack: null },
    context: {},
  });
});

void test('an Error with no stack is reported with none', () => {
  const error = new Error('lost');
  delete error.stack;
  assert.deepEqual(errorReport(error, {}).error, { name: 'Error', message: 'lost', stack: null });
});
