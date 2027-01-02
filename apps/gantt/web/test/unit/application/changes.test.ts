// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The open page following what others change: when it reads itself again, when it waits, when it loads again, and
 * when it opens its stream anew.
 *
 * @remarks
 * A mark is `<access>.<seen>`: `a.1`, `a.2` are one access seeing two things.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NoAccessError } from '../../../src/application/noAccess.ts';
import { makeFollowedPage, makeFollowedUpToDate } from '../../following.ts';

void test('AC1: a change told is read and shown, with no reload', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer();
  assert.deepEqual(page.steps, ['read', 'show']);
});

void test('AC1: the first mark is always read after, so a change made while the page opened is not missed', async () => {
  const page = makeFollowedPage();
  await page.tell({ kind: 'now', mark: 'a.1' });
  await page.answer();
  assert.deepEqual(page.steps, ['open', 'read', 'show']);
});

void test('a burst of changes during a read is one more read after it, never two at a time', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.tell({ kind: 'changed', mark: 'a.3' });
  await page.tell({ kind: 'changed', mark: 'a.4' });
  const during = [...page.steps];
  await page.answer();
  await page.answer();
  assert.deepEqual([during, page.steps], [['read'], ['read', 'show', 'read', 'show']]);
});

void test('a mark the page shows already, and the beat, read nothing', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'now', mark: 'a.1' });
  await page.tell({ kind: 'beat' });
  assert.deepEqual(page.steps, []);
});

void test('a beat that comes before the first mark reads nothing', async () => {
  const page = makeFollowedPage();
  await page.tell({ kind: 'beat' });
  assert.deepEqual([page.steps, page.over.count], [['open'], 0]);
});

void test('a read that fails is reported, and the next change tries again', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer(new Error('HTTP 502'));
  const after = [...page.steps];
  await page.tell({ kind: 'changed', mark: 'a.3' });
  await page.answer();
  assert.deepEqual([after, page.steps], [['read'], ['read', 'read', 'show']]);
  assert.deepEqual(page.reports, [['HTTP 502', { action: 'read what changed' }]]);
});

void test('a change whose read failed is read again when the next stream tells the same mark', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer(new Error('HTTP 502'));
  await page.tell({ kind: 'now', mark: 'a.2' });
  assert.deepEqual(page.steps, ['read', 'read']);
});

void test('a change whose read failed is read again at each beat until it is shown, one read at a time', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer(new Error('HTTP 502'));
  await page.tell({ kind: 'beat' });
  await page.tell({ kind: 'beat' });
  await page.answer(new Error('HTTP 503'));
  await page.tell({ kind: 'beat' });
  await page.answer();
  await page.tell({ kind: 'beat' });
  assert.deepEqual(page.steps, ['read', 'read', 'read', 'show']);
  assert.deepEqual(
    page.reports.map(([error]) => error),
    ['HTTP 502', 'HTTP 503'],
  );
});

void test('AC6: a change whose read failed waits under an open window for the first beat after it is closed', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer(new Error('HTTP 502'));
  page.openWindow();
  await page.tell({ kind: 'beat' });
  const open = [...page.steps];
  await page.closeWindow();
  await page.tell({ kind: 'beat' });
  await page.answer();
  assert.deepEqual([open, page.steps], [['read'], ['read', 'read', 'show']]);
});

/** A page that read `a.2` under an open window: it shows nothing of it until the window is closed. */
async function makeHeld(): ReturnType<typeof makeFollowedUpToDate> {
  const page = await makeFollowedUpToDate();
  page.openWindow();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer();
  return page;
}

void test('AC6: over an open window nothing is shown; once it is closed the page is read again and shown', async () => {
  const page = await makeHeld();
  await page.tell({ kind: 'changed', mark: 'a.3' });
  const open = [...page.steps];
  await page.closeWindow();
  await page.answer();
  assert.deepEqual([open, page.steps], [['read'], ['read', 'read', 'show']]);
});

void test('AC6: a window opened while the page was being read is kept too', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  page.openWindow();
  await page.answer();
  assert.deepEqual(page.steps, ['read']);
});

void test('what the person saved during a read is not undone: the page is read once more', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer({ take: () => false });
  await page.answer();
  assert.deepEqual(page.steps, ['read', 'read', 'show']);
});

void test('AC4: rights changed load the page again once, even over an open window, and nothing is followed after', async () => {
  const page = await makeFollowedUpToDate();
  page.openWindow();
  await page.tell({ kind: 'changed', mark: 'ab.1' });
  await page.tell({ kind: 'gone' });
  page.see(true);
  assert.deepEqual(page.steps, ['close', 'reload']);
});

void test('AC4: one who left loads the page again at once', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'gone' });
  assert.deepEqual(page.steps, ['close', 'reload']);
});

void test('AC4: what was being read when the rights changed is never shown', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.tell({ kind: 'changed', mark: 'b.2' });
  await page.answer();
  assert.deepEqual(page.steps, ['read', 'close', 'reload']);
});

void test('AC4: a stream refused to one who may see the page no more loads it again, over an open window too', async () => {
  const page = await makeFollowedUpToDate();
  page.openWindow();
  await page.tell({ kind: 'lost' });
  await page.answer(new NoAccessError('You are not in this workspace'));
  assert.deepEqual([page.steps, page.reports], [['read', 'close', 'reload'], []]);
});

void test('a stream lost while the person may still see the page shows and loads nothing', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'lost' });
  await page.answer();
  assert.deepEqual(page.steps, ['read']);
});

void test('a page refused its stream from the start does not load again over and over', async () => {
  const page = makeFollowedPage();
  await page.tell({ kind: 'lost' });
  assert.deepEqual(page.steps, ['open']);
});

void test('AC4: the first mark after a reload is where the person stands, not another reload', async () => {
  const page = makeFollowedPage();
  await page.tell({ kind: 'now', mark: 'b.2' });
  assert.deepEqual(page.steps, ['open', 'read']);
});

void test('a workspace switched in another tab loads the page onto it, even over an open window', async () => {
  const page = await makeFollowedUpToDate();
  page.openWindow();
  await page.tell({ kind: 'now', mark: 'a.9' });
  await page.answer({ isElsewhere: true });
  assert.deepEqual(page.steps, ['read', 'close', 'reload']);
});

void test('a workspace switched while a read waits for a window to close is seen by the next stream, not after it', async () => {
  const page = await makeHeld();
  await page.tell({ kind: 'now', mark: 'a.9' });
  await page.answer({ isElsewhere: true });
  assert.deepEqual(page.steps, ['read', 'read', 'close', 'reload']);
});

void test('AC7: a hidden tab holds no stream, from its opening and from the moment it is hidden', async () => {
  const [hidden, page] = [makeFollowedPage(false), await makeFollowedUpToDate()];
  page.see(false);
  page.pass(120_000);
  assert.deepEqual([hidden.steps, page.steps], [[], ['close']]);
});

void test('AC5: a tab shown again opens a stream and shows what changed meanwhile', async () => {
  const page = await makeFollowedUpToDate();
  page.see(false);
  page.see(true);
  await page.tell({ kind: 'now', mark: 'a.2' });
  await page.answer();
  assert.deepEqual(page.steps, ['close', 'open', 'read', 'show']);
});

/** The page after its timer came this many times, two seconds apart, hearing a beat at each time listed. */
async function watched(looks: number, beats: readonly number[] = []): Promise<string[]> {
  const page = await makeFollowedUpToDate();
  for (let look = 1; look <= looks; look += 1) {
    page.pass(2000);
    if (beats.includes(look)) await page.tell({ kind: 'beat' });
  }
  return page.steps;
}

void test('AC5: a stream that told nothing for over a minute is opened again, once; a beat keeps it', async () => {
  assert.deepEqual(
    [await watched(30), await watched(31), await watched(60), await watched(60, [12, 24, 36, 48])],
    [[], ['close', 'open'], ['close', 'open'], []],
  );
});

void test('AC5: a machine that slept opens a stream at the next look; one a little late does not', async () => {
  const [late, slept] = [await makeFollowedUpToDate(), await makeFollowedUpToDate()];
  late.pass(10_000);
  slept.pass(10_001);
  slept.pass(2000);
  assert.deepEqual([late.steps, slept.steps], [[], ['close', 'open']]);
});

void test('AC3: what shows over an open window is read at each new mark, while the rest waits for the window to close', async () => {
  const page = await makeFollowedUpToDate();
  const before = page.over.count;
  page.openWindow();
  await page.tell({ kind: 'changed', mark: 'a.2' });
  await page.answer();
  await page.tell({ kind: 'changed', mark: 'a.3' });
  await page.tell({ kind: 'now', mark: 'a.3' });
  assert.deepEqual([page.over.count - before, page.steps.includes('show')], [2, false]);
});

void test('AC3: a failed read of what shows over a window is reported, and the next mark reads it again', async () => {
  const page = await makeFollowedUpToDate();
  page.over.failure = new Error('HTTP 502');
  await page.tell({ kind: 'changed', mark: 'a.2' });
  page.over.failure = null;
  await page.tell({ kind: 'changed', mark: 'a.3' });
  assert.deepEqual([page.reports, page.over.count], [[['HTTP 502', { action: 'read what changed' }]], 3]);
});

void test('AC3: what shows over an open window, its read failed, is read again at each beat until it is in', async () => {
  const page = await makeFollowedUpToDate();
  page.openWindow();
  page.over.failure = new Error('HTTP 502');
  await page.tell({ kind: 'changed', mark: 'a.2' });
  const before = page.over.count;
  await page.tell({ kind: 'beat' });
  page.over.failure = null;
  await page.tell({ kind: 'beat' });
  await page.tell({ kind: 'beat' });
  assert.deepEqual([page.over.count - before, page.reports.length], [2, 2]);
});

void test('AC6: a mark of other rights loads the page again and reads nothing over a window', async () => {
  const page = await makeFollowedUpToDate();
  await page.tell({ kind: 'changed', mark: 'b.1' });
  assert.deepEqual([page.over.count, page.steps], [1, ['close', 'reload']]);
});
