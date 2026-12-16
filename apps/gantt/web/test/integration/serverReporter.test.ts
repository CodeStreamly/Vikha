// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's ErrorReporter: each report is posted, scrubbed, to `POST /api/errors`; a report the server did not take
 * is written as one JSON line instead.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consoleLine, serverReporter } from '../../src/infrastructure/telemetry/serverReporter.ts';
import { makeEmail } from '../fixtures.ts';

/** A server that answers every post with this status (or rejects with this error), and the lines written aside. */
function setup(answer: number | Error) {
  const posted: [string, string][] = [];
  const lines: string[] = [];
  const reporter = serverReporter(
    async (input, init) => {
      posted.push([input, init.body]);
      if (answer instanceof Error) throw answer;
      return { ok: answer === 202, status: answer };
    },
    (line) => lines.push(line),
  );
  return { reporter, posted, lines };
}

/** A JSON text read back, as nothing more than unknown. */
function parsed(text: string): unknown {
  return JSON.parse(text);
}

/** The error every test reports. */
function failure(): Error {
  const error = new Error(`no plan for ${makeEmail()}`);
  delete error.stack;
  return error;
}

/** The body every test expects posted. */
const BODY = {
  error: { name: 'Error', message: 'no plan for [email]', stack: null },
  context: { action: 'open' },
};

void test('a report is posted scrubbed to /api/errors, and nothing is written aside', async () => {
  const s = setup(202);
  s.reporter.report(failure(), { action: 'open' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    s.posted.map(([input, body]) => [input, parsed(body)]),
    [['/api/errors', BODY]],
  );
  assert.deepEqual(s.lines, []);
});

void test('a report the server refused is written as one JSON line with the status', async () => {
  const s = setup(500);
  s.reporter.report(failure(), { action: 'open' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(s.lines.map(parsed), [{ level: 'error', unsent: 'HTTP 500', ...BODY }]);
});

void test('a report the server never got is written as one JSON line with why', async () => {
  const s = setup(new Error('offline'));
  s.reporter.report(failure(), { action: 'open' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(s.lines.map(parsed), [{ level: 'error', unsent: 'Error: offline', ...BODY }]);
});

void test("the console line goes to the console's error stream", (t) => {
  const written = t.mock.method(console, 'error', () => undefined);
  consoleLine('{"level":"error"}');
  assert.deepEqual(
    written.mock.calls.map((call) => call.arguments),
    [['{"level":"error"}']],
  );
});
