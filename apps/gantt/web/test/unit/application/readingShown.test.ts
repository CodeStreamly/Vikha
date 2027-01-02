// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When the tasks were last read, as the stream's beat tells it to an open page: when the page shows the moment, with
 * nothing read again, and when it leaves it to a later beat.
 *
 * @remarks
 * A mark is `<access>.<seen>`: `a.1`, `a.2` are one access seeing two things.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeFollowedUpToDate } from '../../following.ts';

/** A beat of the stream after a pull at 14:20. */
const BEAT = { kind: 'beat', readAt: '2026-12-03T14:20' } as const;

void test('the moment a beat carries is shown, and the page is not read again', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell(BEAT);
  assert.deepEqual(page.steps, ['read at 2026-12-03T14:20']);
});

void test('while the page is behind the server the moment is not shown: what is read brings its own', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.tell(BEAT);
  await page.answer();
  const caughtUp = [...page.steps];
  await page.tell(BEAT);
  assert.deepEqual([caughtUp, page.steps.slice(2)], [['read', 'show'], ['read at 2026-12-03T14:20']]);
});

void test('a page whose last read failed is read again by the beat, which leaves the moment until that is shown', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer(new Error('HTTP 502'));
  await page.tell(BEAT);
  const behind = [...page.steps];
  await page.answer();
  await page.tell(BEAT);
  assert.deepEqual(
    [behind, page.steps.slice(2)],
    [
      ['read', 'read'],
      ['show', 'read at 2026-12-03T14:20'],
    ],
  );
});

void test('under an open window, where a person may be typing, nothing is drawn; the beat after it is closed is shown', async () => {
  const page = await makeFollowedUpToDate();
  page.openWindow();
  await page.tell(BEAT);
  assert.deepEqual(page.steps, []);
  await page.closeWindow();
  await page.tell(BEAT);
  assert.deepEqual(page.steps, ['read at 2026-12-03T14:20']);
});

void test('a page that was hidden, and one whose stream fell silent, open another and show its first beat, reading nothing', async () => {
  const page = await makeFollowedUpToDate();
  page.see(false);
  page.see(true);
  await page.tell({ kind: 'now', mark: 'a.1' });
  await page.tell(BEAT);
  page.pass(60_001);
  await page.tell({ kind: 'now', mark: 'a.1' });
  await page.tell({ ...BEAT, readAt: '2026-12-03T14:35' });
  assert.deepEqual(page.steps, [
    ...['close', 'open', 'read at 2026-12-03T14:20'],
    ...['close', 'open', 'read at 2026-12-03T14:35'],
  ]);
});
