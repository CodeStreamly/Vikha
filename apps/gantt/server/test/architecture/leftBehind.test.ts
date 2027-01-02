// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whatever a test file changes in the process and does not put back is told by its name: the test files of one worker
 * share the process, so what one of them leaves would pass unseen into the next.
 */
import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { changedSince, standing } from '../standing.ts';

/** An event nobody else listens to. */
const EVENT = 'vikha-left';

/** Take a global away, in a way `vi.unstubAllGlobals` puts back. */
function takeAway(name: string): boolean {
  vi.stubGlobal(name, undefined);
  return Reflect.deleteProperty(globalThis, name);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  process.removeAllListeners(EVENT);
  process.exitCode = undefined;
});

test.each<[string, () => unknown]>([
  ['the clock', () => vi.useFakeTimers()],
  ['the clock', () => vi.setSystemTime(0)],
  ['the working folder', () => vi.spyOn(process, 'cwd').mockReturnValue('/')],
  ['the exit code', () => (process.exitCode = 3)],
  ['the global fetch', () => vi.stubGlobal('fetch', () => 'left')],
  ['the global structuredClone', () => vi.stubGlobal('structuredClone', () => 'left')],
  ['the global structuredClone', () => takeAway('structuredClone')],
  ['the global window', () => vi.stubGlobal('window', {})],
  ['the global navigator', () => vi.spyOn(globalThis, 'navigator', 'get')],
  ['the variable PATH', () => vi.stubEnv('PATH', undefined)],
  ['the variable PATH', () => vi.stubEnv('PATH', '/left')],
  [`who listens to ${EVENT}`, () => process.on(EVENT, () => 'left')],
])('%s is told when a file leaves it changed (%#)', (name, leave) => {
  const found = standing();
  leave();
  assert.equal(changedSince(found).includes(name), true);
});

test('only names are told, never what a variable holds, and nothing of a process left as it was found', () => {
  const found = standing();
  const before = changedSince(found);
  vi.stubEnv('VIKHA_LEFT', 'secret');
  assert.deepEqual([before, changedSince(found)], [[], ['the variable VIKHA_LEFT']]);
});

test('what a library keeps for itself among the globals is no change as it comes, and is one when it is replaced', () => {
  const kept = [Symbol('acme'), '__acme'];
  const found = standing();
  kept.forEach((name) => vi.stubGlobal(name, 'first read'));
  const [added, beside] = [changedSince(found), standing()];
  kept.forEach((name) => vi.stubGlobal(name, 'replaced'));
  assert.deepEqual([added, changedSince(beside).toSorted()], [[], ['the global Symbol(acme)', 'the global __acme']]);
});
