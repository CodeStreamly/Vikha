// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What blocks each item of a built plan: read from the links of the items that block it, and by key from outside it. */
import assert from 'node:assert/strict';
import type { GanttItem } from '@vikha/domain';
import { test } from 'vitest';
import { buildPlan } from '../../src/domain/plan.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import { makeSourced } from '../begun.ts';
import { makeMilestone } from '../planning.ts';
import { sources } from '../support.ts';

/** A task as its source gives it, of the project Lumen unless given another or none. */
function makeTask(key: string, over: Partial<GanttItem> = {}, project: string | null = 'Lumen'): SourcedTask {
  return { ...makeSourced(makeMilestone({ key, type: 'task', project: null, ...over })), project };
}

/** Each item of the plan of these tasks with what it says blocks it. */
function blockersIn(tasks: SourcedTask[]): unknown[] {
  return buildPlan(sources({ tasks })).items.map((item) => [
    item.key,
    'blockedBy' in item ? item.blockedBy : 'not told',
  ]);
}

test('AC1, AC3: an item names every item whose links hold it, done ones too, once each and in order', () => {
  const tasks = [
    makeTask('X-3'),
    makeTask('X-2', { blocks: ['X-1', 'X-3', 'X-3'], status: 'Done', cat: 'done' }),
    makeTask('X-1', { blocks: ['X-3'] }),
  ];
  assert.deepEqual(blockersIn(tasks), [
    ['X-1', ['X-2']],
    ['X-2', 'not told'],
    ['X-3', ['X-1', 'X-2']],
  ]);
});

test('AC1: a blocker outside the plan, not read or of no project, is kept by its key', () => {
  const tasks = [
    makeTask('X-1', { blockedBy: ['Z-9'] }),
    makeTask('X-2', { blocks: ['X-1'] }),
    makeTask('X-3', { blocks: ['X-1'] }, null),
  ];
  assert.deepEqual(blockersIn(tasks), [
    ['X-1', ['X-2', 'X-3', 'Z-9']],
    ['X-2', 'not told'],
  ]);
});

test('AC3: the links of an item read say what it blocks, so both sides of a link agree', () => {
  assert.deepEqual(blockersIn([makeTask('X-1', { blockedBy: ['X-2'] }), makeTask('X-2')]), [
    ['X-1', 'not told'],
    ['X-2', 'not told'],
  ]);
});
