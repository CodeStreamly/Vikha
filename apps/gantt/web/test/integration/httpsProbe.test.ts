// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the copy answers over https, asked from a page over http: a request whose answer the page need not read,
 * sent without cookies and given up after three seconds; no answer rejects.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpsProbe } from '../../src/infrastructure/httpsProbe.ts';

void test('any answer over https will do, asked across origins, past the cache, without cookies and with a time limit', async () => {
  const asked: unknown[] = [];
  const probe = httpsProbe((input, { signal, ...init }) => {
    asked.push([input, init, signal.aborted]);
    return Promise.resolve({ status: 0 });
  });
  await probe('https://vikha-team.local/health');
  assert.deepEqual(asked, [
    ['https://vikha-team.local/health', { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }, false],
  ]);
});

void test('no answer over https rejects with the reason', async () => {
  const probe = httpsProbe(() => Promise.reject(new TypeError('Failed to fetch')));
  await assert.rejects(probe('https://vikha-team.local/health'), /^TypeError: Failed to fetch$/u);
});

void test('a request that never answers is given up after three seconds', async (t) => {
  const limits: number[] = [];
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    limits.push(ms);
    return AbortSignal.abort();
  });
  const probe = httpsProbe((_, { signal }) =>
    signal.aborted ? Promise.reject(new Error('The operation timed out')) : Promise.resolve(),
  );
  await assert.rejects(probe('https://vikha-team.local/health'), /The operation timed out/u);
  assert.deepEqual(limits, [3000]);
});
