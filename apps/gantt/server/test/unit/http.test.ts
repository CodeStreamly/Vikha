// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Temporary failures are retried; definite answers and risky repeats are not.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  body,
  HttpStatusError,
  MAX_RETRY_AFTER,
  RETRY_WAITS,
  withRetries,
  type HttpAnswer,
} from '../../src/infrastructure/http.ts';
import { answer, RecordedWaits } from '../http.ts';

/** An error as fetch throws it when the connection fails. */
function connectionError(): Error {
  return new TypeError('fetch failed');
}

/** An error as fetch throws it when the answer does not come in time. */
function timeoutError(): Error {
  const error = new Error('slow');
  error.name = 'TimeoutError';
  return error;
}

/** A send() giving these in turn: a status, or an error thrown; and the calls made. */
function sequence(...answers: (number | Error)[]): readonly [() => Promise<HttpAnswer>, (number | Error)[]] {
  const calls: (number | Error)[] = [];
  const send = (): Promise<HttpAnswer> => {
    const next = answers[calls.length] ?? 200;
    calls.push(next);
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(answer({}, next));
  };
  return [send, calls];
}

test.each([503, 502, 504, connectionError(), timeoutError()])(
  'a temporary failure is retried until it passes: %s',
  async (hiccup) => {
    const waiting = new RecordedWaits();
    const [send, calls] = sequence(hiccup, hiccup, 200);
    assert.equal((await withRetries(send, 'x', { waiting })).status, 200);
    assert.deepEqual([calls.length, waiting.waits], [3, RETRY_WAITS.slice(0, 2)]);
    assert.match(waiting.said[0] ?? '', /^x: (HTTP 50\d|TypeError|TimeoutError), trying again in 10s$/u);
  },
);

test.each([400, 401, 403, 404, 500])('a definite answer %d is returned at once', async (status) => {
  const waiting = new RecordedWaits();
  const [send, calls] = sequence(status);
  assert.equal((await withRetries(send, 'x', { waiting })).status, status);
  assert.deepEqual([calls.length, waiting.waits], [1, []]);
});

test("after the last retry the failure is the caller's", async () => {
  const waiting = new RecordedWaits();
  const [send, calls] = sequence(503, 503, 503, 503);
  assert.equal((await withRetries(send, 'x', { waiting })).status, 503);
  assert.deepEqual([calls.length, waiting.waits], [1 + RETRY_WAITS.length, [...RETRY_WAITS]]);
  const down = connectionError();
  const [failing] = sequence(down, down, down, down);
  await assert.rejects(withRetries(failing, 'x', { waiting }), down);
});

test('Retry-After is respected and capped', async () => {
  const waiting = new RecordedWaits();
  const answers = [
    answer({}, 429, { 'Retry-After': '7' }),
    answer({}, 429, { 'Retry-After': '9999' }),
    answer({}, 429, { 'Retry-After': 'Wed, 21 Oct' }),
    answer(),
  ];
  let n = 0;
  await withRetries(() => Promise.resolve(answers[n++] ?? answer()), 'x', { waiting });
  assert.deepEqual(waiting.waits, [7, MAX_RETRY_AFTER, 60]);
});

test('a post is not repeated when it may have gone through', async () => {
  const waiting = new RecordedWaits();
  const slow = timeoutError();
  const [timingOut] = sequence(slow);
  await assert.rejects(withRetries(timingOut, 'x', { safe: false, waiting }), slow);
  const [busy, calls] = sequence(503);
  assert.equal((await withRetries(busy, 'x', { safe: false, waiting })).status, 503);
  assert.deepEqual([calls.length, waiting.waits], [1, []]);
});

test('a post is repeated when it surely did not go through', async () => {
  const waiting = new RecordedWaits();
  const [send, calls] = sequence(connectionError(), 429, 200);
  assert.equal((await withRetries(send, 'x', { safe: false, waiting })).status, 200);
  assert.deepEqual([calls.length, waiting.waits], [3, RETRY_WAITS.slice(0, 2)]);
});

test('a value thrown that is not an error is named Error', async () => {
  const waiting = new RecordedWaits();
  let n = 0;
  const send = (): Promise<HttpAnswer> =>
    n++ === 0 ? Promise.reject(new Error('x', { cause: 'plain' })) : Promise.resolve(answer());
  assert.equal((await withRetries(send, 'x', { waiting })).status, 200);
  assert.deepEqual(waiting.said, ['x: Error, trying again in 10s']);
});

test('an answer of 400 or above is an error with its status and the server that answered', () => {
  assert.equal(body(answer('ok'), 'https://x'), 'ok');
  assert.throws(() => body(answer('no', 404), 'https://x/a/b.ics?key=c'), new HttpStatusError(404, 'https://x'));
  assert.throws(() => body(answer('no', 400), 'https://x/a'), new HttpStatusError(400, 'https://x'));
  assert.equal(new HttpStatusError(500, 'u').name, 'HttpStatusError');
});
