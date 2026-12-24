// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What people said of the tasks (#444), as the plan's facts answer it: a task's own word, and the team's one above it. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { factsOf } from '../src/planFacts.ts';
import { makePlan, makeWork } from './plans.ts';

test('#444 AC3: a task right under one said to be the team’s is the team’s too; no other word comes down from above', () => {
  const [above, below] = [makeWork({ key: 'AC-1' }), makeWork({ key: 'AC-2', parent: 'AC-1' })];
  const { isMarked } = factsOf(makePlan({ items: [above, below], marks: { 'AC-1': { shared: true, noDate: true } } }));
  assert.deepEqual(
    [isMarked(above, 'shared'), isMarked(below, 'shared'), isMarked(above, 'noDate'), isMarked(below, 'noDate')],
    [true, true, true, false],
  );
});
