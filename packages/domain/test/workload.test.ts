// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The hours a person's week is planned with, as the design system's `GanttRules.weeklyLoad` plans them: each open,
 * estimated item assigned to them spreads its remaining hours over the working days where it stands (its own, a
 * sub-task's parent's, its milestone's unless that runs without end), a parent's estimate only with no estimated child.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { loadOf } from '../src/load.ts';
import type { GanttItem } from '../src/plan.ts';
import { makeLoadRules, makePerson, makePlan, makeWork } from './plans.ts';

/** The hours planned for Dana in the weeks of 7 and 14 Dec 2026, with these items in the plan. */
function plannedFor(items: GanttItem[]): number[] {
  const week = loadOf(makePlan({ items }), makeLoadRules())(makePerson());
  return ['2026-12-07', '2026-12-14'].map((monday) => week(monday).planned);
}

test('an item’s remaining hours spread evenly over its own working days, week by week', () => {
  assert.deepEqual(plannedFor([makeWork()]), [10, 0]);
  assert.deepEqual(plannedFor([makeWork({ due: '2026-12-18' })]), [5, 5]);
  assert.deepEqual(plannedFor([makeWork({ start: '2026-12-10', due: '2026-12-15' })]), [5, 5]);
  assert.deepEqual(plannedFor([makeWork({ spent: 4 })]), [6, 0]);
  assert.deepEqual(plannedFor([makeWork({ spent: 12 })]), [0, 0]);
});

test('the hours of several items add up, to a tenth', () => {
  const items = [makeWork({ estimate: 1 }), makeWork({ key: 'AC-2', estimate: 3, due: '2026-12-16' })];
  assert.deepEqual(plannedFor(items), [2.9, 1.1]);
});

test('work standing only on a weekend falls on no working day', () => {
  assert.deepEqual(plannedFor([makeWork({ start: '2026-12-12', due: '2026-12-13' })]), [0, 0]);
});

test('a sub-task with no days of its own stands on its parent’s', () => {
  const parent = makeWork({ key: 'AC-2', type: 'story', estimate: null, due: '2026-12-18' });
  const subtask = makeWork({ type: 'subtask', parent: 'AC-2', start: null, due: null });
  assert.deepEqual(plannedFor([parent, subtask]), [5, 5]);
  assert.deepEqual(plannedFor([parent, { ...subtask, start: '2026-12-14', due: '2026-12-14' }]), [0, 10]);
  assert.deepEqual(plannedFor([parent, { ...subtask, start: '2026-12-14' }]), [5, 5]);
});

test('work with no days of its own stands on its milestone’s, unless that runs without end or has none', () => {
  const milestone = makeWork({ key: 'AC-9', type: 'epic', start: '2026-12-14', due: '2026-12-18', estimate: null });
  const story = makeWork({ type: 'story', epic: 'AC-9', start: null });
  assert.deepEqual(plannedFor([milestone, story]), [0, 10]);
  assert.deepEqual(plannedFor([{ ...milestone, loe: true }, story]), [0, 0]);
  assert.deepEqual(plannedFor([{ ...milestone, start: null }, story]), [0, 0]);
  assert.deepEqual(plannedFor([story]), [0, 0]);
});

test('a story on a dated parent that is no sub-task stands on its milestone, not on the parent', () => {
  const parent = makeWork({ key: 'AC-2', estimate: null });
  assert.deepEqual(plannedFor([parent, makeWork({ type: 'story', parent: 'AC-2', due: null })]), [0, 0]);
});

test('a parent’s own estimate counts only when none of its children carries one', () => {
  const parent = makeWork({ key: 'AC-2', type: 'story', estimate: 20 });
  const subtask = makeWork({ type: 'subtask', parent: 'AC-2', estimate: 5 });
  assert.deepEqual(plannedFor([parent, subtask]), [5, 0]);
  assert.deepEqual(plannedFor([parent, { ...subtask, estimate: null }]), [20, 0]);
});

test('only open, estimated work of the person counts: no milestone, invoice, done, canceled or another’s', () => {
  const left = [
    makeWork({ type: 'epic' }),
    makeWork({ invoice: true }),
    makeWork({ cat: 'done' }),
    makeWork({ status: 'Canceled' }),
    makeWork({ assignee: 'omar' }),
    makeWork({ estimate: null }),
    makeWork({ estimate: 0 }),
  ];
  assert.deepEqual(plannedFor(left), [0, 0]);
  assert.deepEqual(plannedFor([makeWork({ invoice: false, status: 'Blocked' })]), [10, 0]);
});
