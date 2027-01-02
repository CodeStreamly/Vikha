// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Temporary failures are retried; definite answers and risky repeats are not.
 */
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { onTestFinished, test, vi } from 'vitest';
import {
  body,
  fetchSendWith,
  HttpStatusError,
  LongAnswerError,
  MAX_RETRY_AFTER,
  REAL_WAITING,
  RETRY_WAITS,
  withRetries,
  type HttpAnswer,
} from '../../src/infrastructure/http.ts';
import { makeRequest } from '../factories.ts';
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

test('a request given up while it waits to be sent again is not sent, and one given up before is never sent', async () => {
  const [giving, reason] = [new AbortController(), new Error('another failed')];
  const waiting = new RecordedWaits();
  const [send, calls] = sequence(503, 200);
  const sleep = (seconds: number, signal?: AbortSignal): Promise<void> => {
    giving.abort(reason);
    return signal === giving.signal ? waiting.sleep(seconds) : Promise.reject(new Error('no signal'));
  };
  const { signal } = giving;
  await assert.rejects(withRetries(send, 'x', { signal, waiting: { say: () => undefined, sleep } }), reason);
  await assert.rejects(withRetries(send, 'x', { signal, waiting }), reason);
  assert.equal(calls.length, 1);
});

test('the last try is not made for one given up meanwhile', async () => {
  const [giving, waiting] = [new AbortController(), new RecordedWaits()];
  const [send, calls] = sequence(503, 503, 503, 200);
  const sleep = (seconds: number): Promise<void> => {
    if (seconds === RETRY_WAITS.at(-1)) giving.abort(new Error('another failed'));
    return waiting.sleep(seconds);
  };
  const giveUp = withRetries(send, 'x', { signal: giving.signal, waiting: { say: () => undefined, sleep } });
  await assert.rejects(giveUp, /^Error: another failed$/u);
  assert.equal(calls.length, RETRY_WAITS.length);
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
  const send = vi.fn<() => Promise<HttpAnswer>>().mockRejectedValueOnce('down').mockResolvedValue(answer());
  assert.equal((await withRetries(send, 'x', { waiting })).status, 200);
  assert.deepEqual(waiting.said, ['x: Error, trying again in 10s']);
});

test('an answer of 400 or above is an error with its status and the server that answered', () => {
  assert.equal(body(answer('ok'), 'https://x'), 'ok');
  assert.throws(() => body(answer('no', 404), 'https://x/a/b.ics?key=c'), new HttpStatusError(404, 'https://x'));
  assert.throws(() => body(answer('no', 400), 'https://x/a'), new HttpStatusError(400, 'https://x'));
  assert.equal(new HttpStatusError(500, 'u').name, 'HttpStatusError');
});

/** What is read of an answer of this many parts, 1 MB each, and how many of them were taken. */
async function readOf(parts: number): Promise<[number | string, number]> {
  let taken = 0;
  const pull = (controller: ReadableStreamDefaultController<Uint8Array>): void => {
    taken += 1;
    controller.enqueue(new Uint8Array(1024 * 1024).fill(0x78));
    if (taken === parts) controller.close();
  };
  const body = new ReadableStream({ pull }, { highWaterMark: 0 });
  const send = fetchSendWith('error', () => Promise.resolve(new Response(body)));
  const read = await send(makeRequest('https://acme.example/')).then(({ text }) => text.length, String);
  return [read, taken];
}

test('an answer of 32 MB is read whole, and a longer one no further than that', async () => {
  assert.deepEqual(
    [await readOf(32), await readOf(40)],
    [
      [32 * 1024 * 1024, 32],
      ['LongAnswerError: The answer is longer than the 32 MB read of one', 33],
    ],
  );
});

test('an answer is read as its text, a letter cut between two parts and the mark before it too; none is empty', async () => {
  const bytes = new TextEncoder().encode('\uFEFFcaf\u00E9');
  const cut = new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(bytes.slice(0, -1));
      controller.enqueue(bytes.slice(-1));
      controller.close();
    },
  });
  const read = async (body: ReadableStream | null): Promise<string> => {
    const send = fetchSendWith('follow', () => Promise.resolve(new Response(body)));
    return (await send(makeRequest('https://acme.example/'))).text;
  };
  const torn = new Response(bytes.slice(0, -1)).body;
  assert.deepEqual([await read(cut), await read(torn), await read(null)], ['caf\u00E9', 'caf\uFFFD', '']);
});

test('an answer too long is final: it is not asked for again', async () => {
  const waiting = new RecordedWaits();
  const [send, calls] = sequence(new LongAnswerError('too long'), 200);
  await assert.rejects(withRetries(send, 'Jira', { waiting }), { name: 'LongAnswerError', message: 'too long' });
  assert.deepEqual([calls.length, waiting.waits], [1, []]);
});

test('a real wait is over in its seconds or once the signal is given, before it or during it, and leaves nothing behind', async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const giving = new AbortController();
  const whole = REAL_WAITING.sleep(60, giving.signal);
  await vi.advanceTimersByTimeAsync(60_000);
  await whole;
  assert.deepEqual(getEventListeners(giving.signal, 'abort'), []);
  const during = REAL_WAITING.sleep(60, giving.signal);
  assert.equal(vi.getTimerCount(), 1);
  giving.abort(new Error('another failed'));
  await Promise.all([during, REAL_WAITING.sleep(60, giving.signal)]);
  assert.equal(vi.getTimerCount(), 0);
});
