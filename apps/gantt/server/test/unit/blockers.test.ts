// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of a built plan, those kept in Vikha and those its tracker says, and what blocks each item by them: an item
 * read, or one from outside the plan by its key.
 */
import assert from 'node:assert/strict';
import { linksIn, waitsOf, type GanttItem } from '@vikha/domain';
import { test } from 'vitest';
import { buildPlan } from '../../src/domain/plan.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import { makeSourced } from '../begun.ts';
import { makeKeptLink, makeTrackedLink } from '../links.ts';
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

test('AC3: a blocker read and finished, but of no project, is on no plan, so its link says that it holds nobody', () => {
  const plan = buildPlan(
    sources({
      tasks: [
        makeTask('X-1', { blockedBy: ['Z-9'] }),
        makeTask('X-2', { blocks: ['X-1'], status: 'Done', cat: 'done' }),
        makeTask('X-3', { blocks: ['X-1'], status: 'Done', cat: 'progress' }, null),
        makeTask('X-4', { blocks: ['X-1'], status: 'Canceled', cat: 'done' }, null),
        makeTask('X-5', { blocks: ['X-1'] }, null),
      ],
    }),
  );
  assert.deepEqual(
    plan.links.map(({ to, open }) => [to, open]),
    [
      ['Z-9', undefined],
      ['X-2', undefined],
      ['X-3', false],
      ['X-4', false],
      ['X-5', undefined],
    ],
  );
  assert.deepEqual(
    waitsOf(linksIn(plan), 'X-1').map(({ other }) => other),
    ['X-5', 'Z-9'],
  );
});

test('AC3: a key no plan holds blocks an item where the tracker names it, and nobody where a link kept in Vikha does', () => {
  const links = [makeKeptLink({ from: 'X-1', to: 'Y-5' }), makeKeptLink({ id: 'link-2', from: 'X-1', to: 'X-2' })];
  const tasks = [makeTask('X-1', { blockedBy: ['Z-9'] }), makeTask('X-2', { blockedBy: ['Y-5'] })];
  assert.deepEqual(
    buildPlan(sources({ tasks, links })).items.map(({ key, blockedBy }) => [key, blockedBy]),
    [
      ['X-1', ['X-2', 'Z-9']],
      ['X-2', ['Y-5']],
    ],
  );
});

test('AC3: the links of an item read say what it blocks, so both sides of a link agree', () => {
  assert.deepEqual(blockersIn([makeTask('X-1', { blockedBy: ['X-2'] }), makeTask('X-2')]), [
    ['X-1', 'not told'],
    ['X-2', 'not told'],
  ]);
});

test('AC2: the plan has the links kept in Vikha as they are, then each the tracker says once, whoever of the two says it', () => {
  const kept = [
    makeKeptLink({ id: 'link-9', kind: 'related', from: 'X-1', to: 'X-2', agent: 'Claude' }),
    makeKeptLink(),
  ];
  const tasks = [
    makeTask('X-2', { blocks: ['X-1', 'Y-5', 'X-1'], blockedBy: ['Z-9'] }),
    makeTask('X-1', { blockedBy: ['X-2'] }),
  ];
  assert.deepEqual(buildPlan(sources({ tasks, links: kept })).links, [
    ...kept,
    ...[makeTrackedLink('X-1', 'X-2'), makeTrackedLink('Y-5', 'X-2'), makeTrackedLink('X-2', 'Z-9')],
  ]);
});

test('AC2: a link kept in Vikha holds a task as one the tracker says does, and one by meaning or by a beginning does not', () => {
  const ends = { from: 'X-1', to: 'X-2' };
  const links = [
    makeKeptLink({ ...ends, id: 'link-1' }),
    makeKeptLink({ ...ends, id: 'link-2', to: 'X-3', kind: 'related' }),
    makeKeptLink({ ...ends, id: 'link-3', to: 'X-4', kind: 'startAfterStart' }),
  ];
  const { items } = buildPlan(
    sources({ links, tasks: [makeTask('X-1'), makeTask('X-2'), makeTask('X-3'), makeTask('X-4')] }),
  );
  assert.deepEqual(
    items.map(({ key, blocks, blockedBy }) => [key, blocks, blockedBy]),
    [
      ['X-1', [], ['X-2']],
      ['X-2', ['X-1'], undefined],
      ['X-3', [], undefined],
      ['X-4', [], undefined],
    ],
  );
});
