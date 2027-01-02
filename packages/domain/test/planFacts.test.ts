// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan's facts: what people said of the tasks (#444), a task's own word and the team's one above it, and the tasks
 * that hold one.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { factsOf } from '../src/planFacts.ts';
import { makeLinks } from './links.ts';
import { makePlan, makeWork } from './plans.ts';

test('#444 AC3: a task right under one said to be the team’s is the team’s too; no other word comes down from above', () => {
  const [above, below] = [makeWork({ key: 'AC-1' }), makeWork({ key: 'AC-2', parent: 'AC-1' })];
  const { isMarked } = factsOf(makePlan({ items: [above, below], marks: { 'AC-1': { shared: true, noDate: true } } }));
  assert.deepEqual(
    [isMarked(above, 'shared'), isMarked(below, 'shared'), isMarked(above, 'noDate'), isMarked(below, 'noDate')],
    [true, true, true, false],
  );
});

test('a task is held by those it begins after the end of, in the plan’s order, and by none the plan does not hold', () => {
  const items = ['AC-1', 'AC-2', 'AC-3', 'AC-4'].map((key) => makeWork({ key }));
  const links = makeLinks(
    ['AC-1', 'startAfterEnd', 'AC-4'],
    ['AC-1', 'startAfterEnd', 'ZZ-1'],
    ['AC-1', 'startAfterEnd', 'AC-2'],
    ['AC-1', 'startAfterStart', 'AC-3'],
  );
  const { blockers } = factsOf(makePlan({ items, links }));
  assert.deepEqual([blockers('AC-1'), blockers('AC-2')], [[items[1], items[3]], []]);
});
