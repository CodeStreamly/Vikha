// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which tasks an answer about a link carries: those that got a line of it, as their reader is sent them. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { movedIn } from '../../src/domain/linksTold.ts';
import { makeFindable } from '../finding.ts';
import { makeLinkLine } from '../links.ts';
import { makeMoved } from '../ownTasks.ts';
import { makeMilestone } from '../planning.ts';

test('a task that got a line of a link is told by either of its keys, and not where it is seen by its name alone', () => {
  const items = [
    makeFindable('PORT-1', { formerKeys: ['HARB-0', 'HARB-1'] }),
    makeMilestone({ key: 'HARB-2' }),
    ...['HARB-3', 'HARB-4', 'HARB-5'].map((key) => makeFindable(key)),
  ];
  const lines = [
    ...['HARB-1', 'HARB-2', 'HARB-4'].map((key) => ({ key, change: makeLinkLine() })),
    { key: 'HARB-5', change: makeMoved('todo', 'done') },
  ];
  assert.deepEqual(
    movedIn({ items }, { lines }).map(({ key }) => key),
    ['PORT-1', 'HARB-4'],
  );
});
