// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which tasks are overdue on Thursday 3 Dec 2026, and which past their day are not. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isOverdue } from '../src/overdue.ts';
import type { GanttItem } from '../src/plan.ts';
import { makeWork } from './plans.ts';

/** Whether a task due the day before is overdue, with this changed. */
function isLate(over: Partial<GanttItem> = {}): boolean {
  return isOverdue(makeWork({ due: '2026-12-02', ...over }), '2026-12-03');
}

test('AC5: a task or a milestone is overdue from the day after its due day', () => {
  const late = [{}, { type: 'epic' }, { due: '2026-12-03' }, { due: '2026-12-04' }, { due: null }] as const;
  assert.deepEqual(
    late.map((over) => isLate(over)),
    [true, true, false, false, false],
  );
});

test('AC5: a sub-task, ongoing work, an invoice, canceled work and done work are never overdue', () => {
  const never: Partial<GanttItem>[] = [
    { type: 'subtask' },
    { type: 'epic', loe: true },
    { invoice: true },
    { status: 'Canceled' },
    { cat: 'done', status: 'Done' },
  ];
  assert.deepEqual(
    never.map((over) => isLate(over)),
    [false, false, false, false, false],
  );
});
