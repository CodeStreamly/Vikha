// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a task's history names to one who sees only some of the tasks and projects; and which thread an answer is in. */
import assert from 'node:assert/strict';
import type { TaskChange } from '@vikha/domain';
import { test } from 'vitest';
import { threadOf } from '../../src/domain/commentThreads.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { historyOfTasks, toldInProjects } from '../../src/domain/seenHistory.ts';
import { makeChangeMade } from '../ownTasks.ts';
import { makeMilestone, makeViewer } from '../planning.ts';
import { sources } from '../support.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

/** A line of this field. */
function makeLine(
  field: 'epic' | 'parent' | 'blocks' | 'project' | 'title',
  from: string | string[] | null,
  to: string | string[],
): TaskChange {
  return { field, from, to, ...makeChangeMade() };
}

test.each(['epic', 'parent'] as const)('a line of the %s names only the task that is seen', (field) => {
  const lines = [makeLine(field, 'AC-1', 'AC-2'), makeLine(field, null, 'AC-1')];
  assert.deepEqual(historyOfTasks(lines, new Set(['AC-2'])), [
    { ...makeLine(field, null, 'AC-2') },
    { ...makeChangeMade(), field, from: null, to: null },
  ]);
});

test('a line of what a task blocks names only those that are seen', () => {
  const [line] = historyOfTasks([makeLine('blocks', ['AC-1', 'AC-2'], ['AC-1'])], new Set(['AC-2']));
  assert.deepEqual([line?.from, line?.to], [['AC-2'], []]);
});

test('every other line is as it is, one of a day too', () => {
  const lines = [
    makeLine('title', 'AC-1', 'AC-9'),
    { field: 'due', from: null, to: '2026-12-09', ...makeChangeMade() } as const,
  ];
  assert.deepEqual(historyOfTasks(lines, new Set()), lines);
});

test('a line of the project names only one that is seen', () => {
  const item = makeMilestone({ history: [makeLine('project', 'pier', 'harbor'), makeLine('epic', 'AC-1', 'AC-2')] });
  const [told] = toldInProjects([item], (id) => id === 'harbor');
  assert.deepEqual(
    told?.history.map(({ from, to }) => [from, to]),
    [
      [null, 'harbor'],
      ['AC-1', 'AC-2'],
    ],
  );
});

test('AC4: an answer stands in the thread of what it answers, and starts one when nobody knows that', () => {
  const said = { at: '2026-12-03T14:05', by: 'pm-1', text: 'Hi' };
  const comments = [
    { ...said, id: 'c-1' },
    { ...said, id: 'c-2', to: 'c-1' },
  ];
  assert.deepEqual(
    [undefined, 'c-1', 'c-2', 'c-404'].map((to) => threadOf(comments, to)),
    [null, 'c-1', 'c-1', null],
  );
});

test('a plan sent to one of a single project names in the histories only what is on it, by a key it had too', () => {
  const lines = [
    makeLine('epic', 'OLD-1', 'AC-1'),
    makeLine('epic', 'AC-1', 'AC-9'),
    makeLine('project', 'app', 'site'),
  ];
  const items = [
    makeMilestone({ key: 'AC-1', project: 'site', formerKeys: ['OLD-1'] }),
    makeMilestone({ key: 'AC-2', project: 'site', history: lines }),
    makeMilestone({ key: 'AC-9', project: 'app' }),
  ];
  const plan = planSeen(
    { ...buildPlan(sources()), items },
    makeViewer({ ...ROLE_TEMPLATES.manager, projects: ['site'] }),
  );
  assert.deepEqual(
    plan.items.find(({ key }) => key === 'AC-2')?.history.map(({ from, to }) => [from, to]),
    [
      ['OLD-1', 'AC-1'],
      ['AC-1', null],
      [null, 'site'],
    ],
  );
});
