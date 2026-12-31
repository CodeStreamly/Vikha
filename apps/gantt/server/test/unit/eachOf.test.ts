// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Work done on every one of a list, only so many at a time. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { eachOf } from '../../src/common/eachOf.ts';

test('each one is worked on once, no more of them at once than said, the next begun as soon as one is over', async () => {
  const [begun, over, first]: [number[], number[], PromiseWithResolvers<undefined>] = [[], [], Promise.withResolvers()];
  const working = eachOf([1, 2, 3, 4], 2, async (one) => {
    begun.push(one);
    if (one === 1) await first.promise;
    over.push(one);
  });
  const atOnce = [...begun];
  await new Promise(setImmediate);
  const meanwhile = [...over];
  first.resolve(undefined);
  await working;
  assert.deepEqual(
    [atOnce, meanwhile, over],
    [
      [1, 2],
      [2, 3, 4],
      [2, 3, 4, 1],
    ],
  );
});

test('work that fails fails the whole', async () => {
  await assert.rejects(
    eachOf(['a'], 3, () => Promise.reject(new Error('no'))),
    /^Error: no$/u,
  );
});
