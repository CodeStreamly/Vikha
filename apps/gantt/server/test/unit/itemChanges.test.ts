// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What changed among the tasks between two readings: a new one, one that differs in anything, one gone, and none. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { itemChanges } from '../../src/domain/itemChanges.ts';
import { makeMilestone } from '../planning.ts';

test('a task new, one moved and one gone are each counted once, one left as it was not at all', () => {
  const kept = ['AC-1', 'AC-2'].map((key) => makeMilestone({ key }));
  const before = [
    ...kept,
    makeMilestone({ key: 'AC-3' }),
    makeMilestone({ key: 'AC-4' }),
    makeMilestone({ key: 'AC-5' }),
  ];
  const after = [...kept, makeMilestone({ key: 'AC-3', due: '2026-12-11' }), makeMilestone({ key: 'AC-6' })];
  assert.deepEqual(
    [itemChanges(before, after), itemChanges(kept, kept), itemChanges([], kept)],
    [
      { added: 1, changed: 1, removed: 2 },
      { added: 0, changed: 0, removed: 0 },
      { added: 2, changed: 0, removed: 0 },
    ],
  );
});
