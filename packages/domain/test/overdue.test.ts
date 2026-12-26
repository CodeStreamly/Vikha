// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which tasks are overdue on Thursday 3 Dec 2026, and which past their day are not: by their own due day, and with none
 * by their milestone's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isOverdue, milestoneOf, overdueSince } from '../src/overdue.ts';
import type { GanttItem } from '../src/plan.ts';
import { makeWork } from './plans.ts';

/** Milestone «Launch», due the day before. */
function makeLaunch(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', due: '2026-12-02', ...over });
}

/** A task of the milestone with no due day of its own. */
function makeDayless(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ epic: 'AC-9', due: null, ...over });
}

/** What makes a task never overdue: a sub-task, an invoice, canceled, done. */
function makeNeverLate(): Partial<GanttItem>[] {
  return [{ type: 'subtask' }, { invoice: true }, { status: 'Canceled' }, { cat: 'done', status: 'Done' }];
}

/** Finds one of these tasks by its key. */
function among(...items: readonly GanttItem[]): (key: string | null) => GanttItem | undefined {
  return (key) => items.find((item) => item.key === key);
}

/** Whether a task due the day before is overdue, with this changed. */
function isLate(over: Partial<GanttItem> = {}): boolean {
  return isOverdue(makeWork({ due: '2026-12-02', ...over }), '2026-12-03', among());
}

/** The day this task is overdue since, beside these others. */
function since(item: GanttItem, ...others: readonly GanttItem[]): string | null {
  return overdueSince(item, '2026-12-03', among(...others));
}

test('AC5: a task or a milestone is overdue from the day after its due day', () => {
  const late = [{}, { type: 'epic' }, { due: '2026-12-03' }, { due: '2026-12-04' }, { due: null }] as const;
  assert.deepEqual(
    late.map((over) => isLate(over)),
    [true, true, false, false, false],
  );
});

test('AC5: a sub-task, ongoing work, an invoice, canceled work and done work are never overdue', () => {
  const late = [{ type: 'epic', loe: true } as const, ...makeNeverLate()].map((over) => isLate(over));
  assert.deepEqual(late, [false, false, false, false, false]);
});

test('a task with no due day is overdue from the day after its milestone’s, and tells that day', () => {
  const milestones = [makeLaunch(), makeLaunch({ due: '2026-12-03' }), makeLaunch({ due: null })];
  assert.deepEqual(
    milestones.map((milestone) => since(makeDayless(), milestone)),
    ['2026-12-02', null, null],
  );
});

test('a task with a due day goes by its own, whatever its milestone’s day', () => {
  const [late, ahead] = [makeDayless({ due: '2026-12-01' }), makeDayless({ due: '2026-12-04' })];
  assert.deepEqual([since(late, makeLaunch()), since(ahead, makeLaunch())], ['2026-12-01', null]);
});

test('a sub-task, ongoing work, an invoice, canceled and done work are not overdue by their milestone’s day either', () => {
  const days = [{ loe: true }, ...makeNeverLate()].map((over) => since(makeDayless(over), makeLaunch()));
  assert.deepEqual(days, [null, null, null, null, null]);
});

test('a milestone with no due day goes by nobody else’s', () => {
  assert.equal(since(makeLaunch({ key: 'AC-1', due: null, epic: 'AC-9' }), makeLaunch()), null);
});

test('a task’s milestone is its own, else its parent’s; one it names that is not in the plan is none', () => {
  const [milestone, other] = [makeLaunch(), makeLaunch({ key: 'AC-8' })];
  const parent = makeWork({ key: 'AC-2', epic: 'AC-8' });
  const itemOf = among(milestone, other, parent);
  const named = [
    { epic: 'AC-9', parent: 'AC-2' },
    { epic: null, parent: 'AC-2' },
    { epic: null, parent: 'AC-7' },
    { epic: 'AC-7', parent: 'AC-2' },
    { epic: null, parent: null },
  ].map((over) => milestoneOf(makeWork(over), itemOf)?.key);
  assert.deepEqual(named, ['AC-9', 'AC-8', undefined, undefined, undefined]);
});

test('a milestone without end, a canceled one and one that is done give no day to the work left under them', () => {
  const milestones = [makeLaunch({ loe: true }), makeLaunch({ status: 'Canceled' }), makeLaunch({ cat: 'done' })];
  assert.deepEqual(
    milestones.map((milestone) => since(makeDayless(), milestone)),
    [null, null, null],
  );
});

test('work left under a milestone that is done is overdue by its own day alone', () => {
  assert.equal(since(makeDayless({ due: '2026-12-01' }), makeLaunch({ cat: 'done' })), '2026-12-01');
});
