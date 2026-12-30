// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A line of steps: each starts once the one before is over, and a failed step does not stop the next. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { Serial, SharedStep } from '../src/serial.ts';

/** A step begun in the line that waits to be let go: its answer, and what lets it go. */
function begunIn(line: Serial, seen: string[]): { readonly answer: Promise<number>; readonly release: () => void } {
  const waiting = Promise.withResolvers<undefined>();
  const answer = line.run(async () => {
    seen.push('first started');
    await waiting.promise;
    seen.push('first over');
    return 1;
  });
  const release = (): void => {
    waiting.resolve(undefined);
  };
  return { answer, release };
}

test('a step starts only once the one asked before it is over, and answers its own value', async () => {
  const line = new Serial();
  const seen: string[] = [];
  const first = begunIn(line, seen);
  const second = line.run(() => {
    seen.push('second started');
    return Promise.resolve(2);
  });
  await Promise.resolve();
  first.release();
  assert.deepEqual([await first.answer, await second, seen], [1, 2, ['first started', 'first over', 'second started']]);
});

test('a failed step rejects for its caller and the next step still runs', async () => {
  const line = new Serial();
  const failed = line.run(() => Promise.reject(new Error('the pull failed')));
  const next = line.run(() => Promise.resolve('ran'));
  await assert.rejects(failed, { message: 'the pull failed' });
  assert.equal(await next, 'ran');
});

test('a step shared by those who ask before it begins runs once for them, in its turn, and anew for who asks after', async () => {
  const line = new Serial();
  const seen: string[] = [];
  const first = begunIn(line, seen);
  let times = 0;
  const shared = new SharedStep(line, () => {
    times += 1;
    seen.push(`shared ${String(times)}`);
    return times === 1 ? Promise.reject(new Error('down')) : Promise.resolve(times);
  });
  const waiting = Promise.all([shared.ask(), shared.ask()].map((asked) => asked.then(String, String)));
  await Promise.resolve();
  first.release();
  const failed = await waiting;
  assert.deepEqual([await shared.ask(), failed], [2, ['Error: down', 'Error: down']]);
  assert.deepEqual(seen, ['first started', 'first over', 'shared 1', 'shared 2']);
});
