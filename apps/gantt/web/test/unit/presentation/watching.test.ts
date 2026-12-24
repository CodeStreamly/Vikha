// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the browser says of the person at the page: whether it is shown, the windows open over it, the time.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presenceIn, pulseIn, windowsIn, type WatchedWindow } from '../../../src/presentation/watching.ts';
import { settled } from '../../following.ts';

/** A browser's window worked by hand: the listeners by event, the timers, the page's observers, what is on the page. */
function makeWatched() {
  const listeners = new Map<string, () => void>();
  const [timers, observers]: [[() => void, number][], Set<() => void>] = [[], new Set()];
  const page = {
    visibilityState: 'visible',
    selectors: ['[role="dialog"][aria-modal="true"], .vk-setpage'],
    observed: [''],
  };
  const listen = (type: string, heard: () => void): void => void listeners.set(type, heard);
  const at: WatchedWindow = {
    document: {
      get visibilityState() {
        return page.visibilityState;
      },
      addEventListener: listen,
      querySelector: (selector) => (page.selectors.includes(selector) ? {} : null),
      body: { name: 'body' },
    },
    addEventListener: listen,
    MutationObserver: class {
      readonly #changed: () => void;
      constructor(changed: () => void) {
        this.#changed = changed;
      }
      observe(target: object, options: object): void {
        observers.add(this.#changed);
        page.observed = [JSON.stringify([target, options])];
      }
      disconnect(): void {
        observers.delete(this.#changed);
      }
    },
    Date: { now: () => 1234 },
    setInterval: (work, ms) => timers.push([work, ms]),
  };
  const change = (): void => {
    for (const changed of observers) changed();
  };
  return { at, page, listeners, timers, observers, change };
}

void test('AC5: the page is shown or not, and is heard shown, hidden and back on the network', () => {
  const { at, page, listeners } = makeWatched();
  const [presence, heard]: [ReturnType<typeof presenceIn>, boolean[]] = [presenceIn(at), []];
  presence.watch(() => heard.push(presence.isShown()));
  listeners.get('online')?.();
  page.visibilityState = 'hidden';
  listeners.get('visibilitychange')?.();
  assert.deepEqual(
    [heard, [...listeners.keys()]],
    [
      [true, false],
      ['visibilitychange', 'online'],
    ],
  );
});

void test('the time is the browser’s clock, and work comes by its timer', () => {
  const { at, timers } = makeWatched();
  const work = (): void => undefined;
  pulseIn(at).every(2000, work);
  assert.deepEqual([pulseIn(at).now(), timers], [1234, [[work, 2000]]]);
});

void test('AC6 and #432: a window, or the settings page, is open until it leaves the page; the page is observed only while that is waited for', async () => {
  const { at, page, observers, change } = makeWatched();
  const [windows, steps]: [ReturnType<typeof windowsIn>, string[]] = [windowsIn(at), []];
  const waiting = windows.closed().then(() => steps.push('closed'));
  change();
  await settled();
  steps.push(`open ${String(windows.isOpen())}, observed ${String(observers.size)}`);
  page.selectors = [];
  change();
  await waiting;
  assert.deepEqual([steps, windows.isOpen(), observers.size], [['open true, observed 1', 'closed'], false, 0]);
  assert.deepEqual(page.observed, ['[{"name":"body"},{"childList":true,"subtree":true}]']);
});
