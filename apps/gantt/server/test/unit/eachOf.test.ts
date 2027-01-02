// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Work done on every one of a list, only so many at a time, and what is left of it once one of them fails. */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'vitest';
import { eachOf } from '../../src/common/eachOf.ts';

/** What the list holds while this one is still held; then it is let go and the work seen to its end. */
async function heldMeanwhile<T>(
  list: readonly T[],
  held: PromiseWithResolvers<undefined>,
  working: Promise<void>,
): Promise<T[]> {
  await new Promise(setImmediate);
  const there = [...list];
  held.resolve(undefined);
  await working;
  return there;
}

test('each one is worked on once, no more of them at once than said, the next begun as soon as one is over', async () => {
  const [begun, over, first]: [number[], number[], PromiseWithResolvers<undefined>] = [[], [], Promise.withResolvers()];
  const working = eachOf([1, 2, 3, 4], 2, async (one) => {
    begun.push(one);
    if (one === 1) await first.promise;
    over.push(one);
  });
  const atOnce = [...begun];
  const meanwhile = await heldMeanwhile(over, first, working);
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

test('nothing is begun after a failure, and it is told only once what was begun is over', async () => {
  const [begun, told]: [number[], string[]] = [[], []];
  const slow = Promise.withResolvers<undefined>();
  const working = eachOf([1, 2, 3, 4, 5], 2, async (one) => {
    begun.push(one);
    if (one === 1) throw new Error('no');
    await slow.promise;
    told.push('the second is over');
  }).catch((error: unknown) => {
    told.push(String(error));
  });
  const meanwhile = await heldMeanwhile(told, slow, working);
  assert.deepEqual([begun, meanwhile, told], [[1, 2], [], ['the second is over', 'Error: no']]);
});

test('whoever is at work is told of the first failure as soon as it is there, and not before', async () => {
  const told: string[] = [];
  const failure = new Error('no');
  const working = eachOf(['waits', 'fails'], 2, async (one, signal) => {
    if (one === 'waits') await once(signal, 'abort').then(() => told.push('told'));
    signal.throwIfAborted();
    await new Promise(setImmediate);
    told.push('not yet');
    throw failure;
  });
  await assert.rejects(working, failure);
  assert.deepEqual(told, ['not yet', 'told']);
});

test('of two that fail the first to fail is told', async () => {
  const slow = Promise.withResolvers<undefined>();
  const working = eachOf(['late', 'soon'], 2, async (one) => {
    if (one === 'late') await slow.promise;
    throw new Error(one);
  });
  await new Promise(setImmediate);
  slow.resolve(undefined);
  await assert.rejects(working, /^Error: soon$/u);
});
