// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the server's answers: a complete answer comes back, a refusal names the server's error or the HTTP status.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError, NotConnectedError, ServerFailureError } from '../../src/application/ports.ts';
import { answered, failureOf, jsonRequest, readRequest } from '../../src/infrastructure/serverAnswer.ts';
import type { Reply } from '../../src/infrastructure/serverAnswer.ts';

/** An answer the page wants: a count. */
interface Counted {
  error?: string;
  count: number;
}

/** Whether an answer carries its count. */
const complete = (answer: Partial<Counted>): answer is Counted => typeof answer.count === 'number';

/** A reply with this status whose body reads as `body`, or fails to read when `body` is an Error. */
function makeReply(status: number, body: unknown): Reply {
  return {
    ok: status < 400,
    status,
    json: () => (body instanceof Error ? Promise.reject(body) : Promise.resolve(body)),
  };
}

void test('a complete answer to a request that succeeded comes back as it is', async () => {
  assert.deepEqual(await answered(makeReply(200, { count: 3 }), complete), { count: 3 });
});

void test("a refusal names the server's own error", async () => {
  await assert.rejects(answered(makeReply(409, { error: 'The payment changed meanwhile' }), complete), {
    message: 'The payment changed meanwhile',
  });
});

void test('a 409 that names no task source connected is that state, apart from a changed record', async () => {
  const reply = makeReply(409, { error: 'No tracker account', reason: 'not-connected' });
  const failure = await answered(reply, complete).then(
    () => null,
    (error: unknown) => error,
  );
  assert.deepEqual(
    [failure instanceof NotConnectedError, failure instanceof ConflictError, String(failure)],
    [true, false, 'NotConnectedError: No tracker account'],
  );
});

void test('AC7: a failure that names its request code carries the code, for the error screen and the report', async () => {
  const failure = await answered(makeReply(500, { error: 'Internal error', code: 'req-7f3a' }), complete).then(
    () => null,
    (error: unknown) => error,
  );
  assert.ok(failure instanceof ServerFailureError);
  assert.deepEqual([failure.name, failure.message, failure.code], ['ServerFailureError', 'Internal error', 'req-7f3a']);
});

void test('#769: a database that is away is told by its kind beside the words and the code; any other failure has none', async () => {
  const away = failureOf(503, { error: 'Not reached', code: 'req-8', reason: 'database-away' });
  const other = failureOf(500, { error: 'Internal error', code: 'req-9' });
  assert.deepEqual(
    [away, other].map((failure) => failure instanceof ServerFailureError && [failure.code, failure.kind]),
    [
      ['req-8', 'database-away'],
      ['req-9', null],
    ],
  );
});

void test('AC7: a failure with no code, or a code that is not text, carries none', async () => {
  const bodies = [{ error: 'Internal error' }, { error: 'Internal error', code: 7 }];
  const failures = await Promise.all(
    bodies.map((body) =>
      answered(makeReply(500, body), complete).then(
        () => null,
        (error: unknown) => error,
      ),
    ),
  );
  assert.deepEqual(
    failures.map((failure) => [failure instanceof Error, failure instanceof ServerFailureError]),
    [
      [true, false],
      [true, false],
    ],
  );
});

void test('a request that failed is no answer, whatever its body holds', async () => {
  await assert.rejects(answered(makeReply(500, { count: 3 }), complete), { message: 'HTTP 500' });
});

void test('a body that is not JSON names the HTTP status and why it could not be read, one that is no object the status', async () => {
  const unreadable = new SyntaxError('Unexpected token <');
  await assert.rejects(answered(makeReply(502, unreadable), complete), { message: 'HTTP 502', cause: unreadable });
  await assert.rejects(answered(makeReply(200, 'ok'), complete), { message: 'HTTP 200' });
});

void test('a read asks for JSON, and a write sends its body as JSON and asks for JSON back', () => {
  assert.deepEqual(
    [readRequest('GET'), jsonRequest('PUT', { rights: 'read' })],
    [
      { method: 'GET', headers: { Accept: 'application/json' } },
      {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: '{"rights":"read"}',
      },
    ],
  );
});

void test('AC4: a person signed out, or with no right here, is refused as such with the reason; no other failure is', async () => {
  const statuses = [401, 403, 404, 500];
  const failures = await Promise.all(
    statuses.map((status) =>
      answered(makeReply(status, { error: 'Enter first' }), complete).then(
        () => null,
        (error: unknown) => (error instanceof Error ? [error.name, error.message] : null),
      ),
    ),
  );
  assert.deepEqual(failures, [
    ['NoAccessError', 'Enter first'],
    ['NoAccessError', 'Enter first'],
    ['Error', 'Enter first'],
    ['Error', 'Enter first'],
  ]);
});
