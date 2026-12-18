// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the server's answers: a complete answer comes back, a refusal names the server's error or the HTTP status.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError, NotConnectedError } from '../../src/application/ports.ts';
import { answered, jsonRequest, readRequest } from '../../src/infrastructure/serverAnswer.ts';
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

void test('a body that is not JSON, or not an object, names the HTTP status', async () => {
  await assert.rejects(answered(makeReply(502, new SyntaxError('Unexpected token <')), complete), {
    message: 'HTTP 502',
  });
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
