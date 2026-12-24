// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A milestone's critical path: from its task finishing last, blocker by blocker, back to the start. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { criticalPathOf } from '../src/criticalPath.ts';
import type { GanttItem } from '../src/plan.ts';
import { makeWork } from './plans.ts';

/** A task of the milestone due on this day of December 2026, blocking these. */
function makeStep(key: string, due: string, over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key, epic: 'AC-9', start: '2026-12-01', due: `2026-12-${due}`, ...over });
}

/** The path of the milestone over these tasks, from its end back. */
function pathOf(...items: GanttItem[]): string[] {
  return [...criticalPathOf(items, 'AC-9')];
}

test('AC4: the path ends with the task finishing last and steps back by the blocker finishing last', () => {
  const steps = [
    makeStep('AC-1', '04', { blocks: ['AC-3'] }),
    makeStep('AC-2', '08', { blocks: ['AC-3'] }),
    makeStep('AC-3', '18'),
    makeStep('AC-4', '02', { blocks: ['AC-7', 'AC-2'] }),
    makeStep('AC-5', '17'),
  ];
  assert.deepEqual(pathOf(...steps), ['AC-3', 'AC-2', 'AC-4']);
});

test('AC4: of tasks finishing on one day the plan’s first is on the path', () => {
  const steps = [
    makeStep('AC-1', '11', { blocks: ['AC-3'] }),
    makeStep('AC-2', '11', { blocks: ['AC-3'] }),
    makeStep('AC-3', '18'),
    makeStep('AC-4', '18'),
  ];
  assert.deepEqual(pathOf(...steps), ['AC-3', 'AC-1']);
});

test('AC4: a sub-task, a canceled task, one missing a day and one of another milestone are not on it', () => {
  const blocks = ['AC-1'];
  const others = [
    makeStep('AC-2', '20', { blocks, type: 'subtask' }),
    makeStep('AC-3', '20', { blocks, status: 'Canceled' }),
    makeStep('AC-4', '20', { blocks, start: null }),
    makeStep('AC-5', '20', { blocks, due: null }),
    makeStep('AC-6', '20', { blocks, epic: 'AC-8' }),
  ];
  assert.deepEqual([pathOf(...others, makeStep('AC-1', '11')), pathOf(...others), pathOf()], [['AC-1'], [], []]);
});

test('AC4: tasks that block each other in a circle are each on the path once', () => {
  const steps = [makeStep('AC-1', '11', { blocks: ['AC-2'] }), makeStep('AC-2', '18', { blocks: ['AC-1'] })];
  assert.deepEqual(pathOf(...steps), ['AC-2', 'AC-1']);
});
