// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The server's versions kept up while the page is open: the last answer, drawn at each, and «Updates» acting over it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerUpdates } from '@vikha/domain';
import { VersionWatch } from '../../../src/application/versionWatch.ts';
import { reporter, serverUpdates } from '../../fixtures.ts';

/** The versions watched over a server that gives these answers in turn (null: it cannot be reached). */
function makeWatch(...answers: readonly (ServerUpdates | null)[]) {
  const [events, left, heard] = [[] as string[], [...answers], reporter()];
  const next = (): Promise<ServerUpdates> => {
    const answer = left.shift() ?? null;
    return answer === null ? Promise.reject(new Error('offline')) : Promise.resolve(answer);
  };
  const watch = new VersionWatch({
    source: {
      ...{ status: next, check: next, choose: () => Promise.resolve() },
      start: (version) => {
        events.push(`start ${version}`);
        return Promise.resolve();
      },
    },
    wait: () => Promise.resolve(),
    reload: () => events.push('reload'),
    redraw: () => events.push('redraw'),
    reporter: heard,
  });
  return { watch, events, reports: heard.reports };
}

void test('nothing is known before the first answer, and a server that then falls silent leaves the last one', async () => {
  const { watch, events, reports } = makeWatch(serverUpdates());
  const before = watch.shown();
  await watch.read();
  await watch.read();
  assert.deepEqual([before, watch.shown()?.current, events, reports.length], [null, '1.4.0', ['redraw', 'redraw'], 1]);
});

void test('«Check for updates» leaves its answer shown and draws it', async () => {
  const { watch, events } = makeWatch(serverUpdates({ current: '1.4.1' }));
  await watch.actions.onCheck();
  assert.deepEqual([watch.shown()?.current, events], ['1.4.1', ['redraw']]);
});

void test('the update started is the newest release of the last answer, and the page reloads onto it', async () => {
  const { watch, events } = makeWatch(serverUpdates(), serverUpdates({ current: '1.5.0' }));
  watch.actions.onUpdate();
  await watch.read();
  watch.actions.onUpdate();
  await new Promise(setImmediate);
  assert.deepEqual(events, ['redraw', 'start 1.5.0', 'reload']);
});
