// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A line of steps: each starts once the one before is over, and a failed step does not stop the next. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { Serial } from '../../src/application/serial.ts';

test('a step starts only once the one asked before it is over, and answers its own value', async () => {
  const line = new Serial();
  const seen: string[] = [];
  let release = (): void => undefined;
  const first = line.run(async () => {
    seen.push('first started');
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    seen.push('first over');
    return 1;
  });
  const second = line.run(() => {
    seen.push('second started');
    return Promise.resolve(2);
  });
  await Promise.resolve();
  release();
  assert.deepEqual([await first, await second, seen], [1, 2, ['first started', 'first over', 'second started']]);
});

test('a failed step rejects for its caller and the next step still runs', async () => {
  const line = new Serial();
  const failed = line.run(() => Promise.reject(new Error('the pull failed')));
  const next = line.run(() => Promise.resolve('ran'));
  await assert.rejects(failed, { message: 'the pull failed' });
  assert.equal(await next, 'ran');
});
