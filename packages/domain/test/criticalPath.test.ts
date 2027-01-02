// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A milestone's critical path: from its task finishing last, back by what each begins after the end of, to the start. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { criticalPathOf } from '../src/criticalPath.ts';
import { LINK_KINDS } from '../src/linkKinds.ts';
import type { GanttItem } from '../src/plan.ts';
import { makeLinks } from './links.ts';
import { makeWork } from './plans.ts';

/** A task of the milestone due on this day of December 2026. */
function makeStep(key: string, due: string, over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key, epic: 'AC-9', start: '2026-12-01', due: `2026-12-${due}`, ...over });
}

/** The path of the milestone over these tasks, from its end back; each pair names a task and one it begins after. */
function pathOf(items: readonly GanttItem[], ...turns: readonly (readonly [string, string])[]): string[] {
  const links = makeLinks(...turns.map(([from, to]) => [from, 'startAfterEnd', to] as const));
  return [...criticalPathOf({ items, links }, 'AC-9')];
}

test('AC4: the path ends with the task finishing last and steps back by the one finishing last before it', () => {
  const steps = [
    makeStep('AC-1', '04'),
    makeStep('AC-2', '08'),
    makeStep('AC-3', '18'),
    makeStep('AC-4', '02'),
    makeStep('AC-5', '17'),
  ];
  assert.deepEqual(pathOf(steps, ['AC-3', 'AC-1'], ['AC-3', 'AC-2'], ['AC-7', 'AC-4'], ['AC-2', 'AC-4']), [
    'AC-3',
    'AC-2',
    'AC-4',
  ]);
});

test('AC4: of tasks finishing on one day the plan’s first is on the path', () => {
  const steps = [makeStep('AC-1', '11'), makeStep('AC-2', '11'), makeStep('AC-3', '18'), makeStep('AC-4', '18')];
  assert.deepEqual(pathOf(steps, ['AC-3', 'AC-2'], ['AC-3', 'AC-1']), ['AC-3', 'AC-1']);
});

test('AC4: a sub-task, a canceled task, one missing a day and one of another milestone are not on it', () => {
  const others = [
    makeStep('AC-2', '20', { type: 'subtask' }),
    makeStep('AC-3', '20', { status: 'Canceled' }),
    makeStep('AC-4', '20', { start: null }),
    makeStep('AC-5', '20', { due: null }),
    makeStep('AC-6', '20', { epic: 'AC-8' }),
  ];
  const turns = others.map(({ key }) => ['AC-1', key] as const);
  assert.deepEqual(
    [pathOf([...others, makeStep('AC-1', '11')], ...turns), pathOf(others, ...turns), pathOf([])],
    [['AC-1'], [], []],
  );
});

test('AC4: tasks that wait for each other in a circle are each on the path once', () => {
  const steps = [makeStep('AC-1', '11'), makeStep('AC-2', '18')];
  assert.deepEqual(pathOf(steps, ['AC-2', 'AC-1'], ['AC-1', 'AC-2']), ['AC-2', 'AC-1']);
});

test('only a link that holds a start until an end is a step of the path', () => {
  const items = [makeStep('AC-1', '11'), makeStep('AC-2', '18')];
  const paths = LINK_KINDS.map(({ id }) => [
    ...criticalPathOf({ items, links: makeLinks(['AC-2', id, 'AC-1']) }, 'AC-9'),
  ]);
  const alone = ['AC-2'];
  assert.deepEqual(paths, [['AC-2', 'AC-1'], alone, alone, alone, alone, alone, alone, alone]);
});
