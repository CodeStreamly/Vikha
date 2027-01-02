// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save that meets a busy database at any of its questions is told as it is, on the page and through an agent, for
 * every kind of change: that nothing was kept only when nothing was, and that a kept one may have been (`test/busyDatabase.ts`).
 */
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { test } from 'vitest';
import { byBusyAgent, onBusyPage } from '../busyDatabase.ts';
import { everyWork } from '../everyWork.ts';
import { pageWorks } from '../standingWorks.ts';
import type { Outcome } from '../waitingSaves.ts';

/** What one is told when nothing was kept, and when it may have been. */
const [BUSY, NOT_KNOWN] = [
  "Vikha's database did not answer in time: try again in a minute",
  'no answer from the server, so it is not known whether it was kept',
];

/** What may come of a save on the page. */
const ON_PAGE: readonly Outcome[] = [
  [[503, BUSY], false],
  [[500, NOT_KNOWN], true],
  ['done', true],
];

/** What may come of one through an agent: the entry for clients answers as the page does, the tool in words. */
const BY_AGENT: readonly Outcome[] = [...ON_PAGE, [BUSY, false], [NOT_KNOWN, true]];

/** What came of a save and may not. */
const untrue = (came: readonly Outcome[], may: readonly Outcome[]): readonly Outcome[] =>
  came.filter((outcome) => !may.some((one) => isDeepStrictEqual(one, outcome)));

test.each(everyWork())('%s that meets a busy database is told as it is', async (_name, work) => {
  const [page, agent] = [await onBusyPage(work), await byBusyAgent(work)];
  assert.deepEqual(
    [page[0], agent[0], untrue(page, ON_PAGE), untrue(agent, BY_AGENT)],
    [[[503, BUSY], false], [[503, BUSY], false], [], []],
  );
});

test.each(pageWorks())('%s that meets a busy database is told as it is', async (_name, work) => {
  const page = await onBusyPage(work);
  assert.deepEqual([page[0], untrue(page, ON_PAGE)], [[[503, BUSY], false], []]);
});
