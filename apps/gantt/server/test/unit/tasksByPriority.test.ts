// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Tasks found by the priorities a workspace keeps for itself: put in the order of its own list, and asked for by what it
 * calls one; one who is not sent the list learns nothing of it here either.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type GanttItem, type GanttPlan, type WorkPriorities } from '@vikha/domain';
import { test } from 'vitest';
import { withPrioritiesSeen } from '../../src/domain/seenPriorities.ts';
import { tasksFound } from '../../src/domain/tasksFound.ts';
import { keysFound, makeFindable, makeSearched } from '../finding.ts';
import { makeMilestone } from '../planning.ts';
import { makeChoice, makePriority } from '../priorities.ts';

/** «Critical», «Low», `high` called «Must», «Normal» and «Café» no task has, in this order; a new task gets `normal`. */
const makeOwnList = (): WorkPriorities => ({
  priorities: [
    makePriority(),
    makePriority({ id: 'low', name: null }),
    makePriority({ id: 'high', name: 'Must' }),
    makePriority({ id: 'normal', name: null }),
    makePriority({ id: 'p-cafe', name: 'Cafe\u0301' }),
  ],
  priority: 'normal',
});

/** Tasks of the pier, which works with all of them, and of the site, whose new tasks get `low`; a milestone of each. */
function makeOwnRanked(): GanttPlan {
  const pier = (key: string, over: Partial<GanttItem>): GanttItem => makeFindable(key, { project: 'pier', ...over });
  return makeSearched(
    [
      pier('PIER-1', {}),
      pier('PIER-2', { priority: 'high', priorityName: 'Must' }),
      makeMilestone({ key: 'PIER-3', project: 'pier', priority: null, priorityName: null }),
      makeFindable('HARB-1', { priority: 'low', priorityName: null }),
      makeFindable('HARB-2', { priority: 'critical', priorityName: 'Critical' }),
      makeMilestone({ key: 'HARB-3' }),
    ],
    {
      projects: [
        { id: 'pier', name: 'Pier', priority: 1, team: [] },
        { id: 'site', name: 'Site', priority: 1, team: [], priorities: makeChoice({ ids: ['critical', 'low'] }) },
      ],
      work: { ...USUAL_WORK, ...makeOwnList() },
    },
  );
}

/** What these priorities find: the keys, and what was named that is not known. */
function asked(plan: GanttPlan, priorities: readonly string[]): readonly [string[], readonly string[]] {
  const { tasks, unknown } = tasksFound(plan, { priorities }, { skip: 0, limit: 50 });
  return [tasks.map(({ item }) => item.key), unknown];
}

test('AC2: tasks come in the order of the workspace’s own list, one with none as a new one of its project', () => {
  const order = ['HARB-2', 'HARB-1', 'HARB-3', 'PIER-2', 'PIER-1', 'PIER-3'];
  assert.deepEqual(keysFound(makeOwnRanked(), {}), order);
});

test.each<[string, string[], string[]]>([
  ['the name the workspace gave it', [' MUST '], ['PIER-2']],
  ['its id', ['high'], ['PIER-2']],
  ['the word of one nobody renamed', ['Normal'], ['PIER-1']],
  ['any of several', ['critical', 'Low'], ['HARB-2', 'HARB-1']],
  ['one no task has', ['caf\u00e9'], []],
])('AC2: tasks are found by a priority said by %s', (_by, said, keys) => {
  assert.deepEqual(asked(makeOwnRanked(), said), [keys, []]);
});

test('AC2: a priority that is not there is told, and the tasks of the one that is are found', () => {
  const unknown = ['No priority «Urgent» among those that may be seen'];
  assert.deepEqual(asked(makeOwnRanked(), ['Urgent', 'Must']), [['PIER-2'], unknown]);
});

test('AC4: one who is not sent the list knows a priority by a task they see, and no order of them', () => {
  const plan = withPrioritiesSeen(makeOwnRanked(), { isClient: true });
  const unknown = ['cafe\u0301', 'Urgent'].map((said) => `No priority «${said}» among those that may be seen`);
  assert.deepEqual(asked(plan, ['Must', 'critical', 'cafe\u0301', 'Urgent']), [['HARB-2', 'PIER-2'], unknown]);
  assert.deepEqual(keysFound(plan, {}), ['HARB-1', 'HARB-2', 'HARB-3', 'PIER-1', 'PIER-2', 'PIER-3']);
});
