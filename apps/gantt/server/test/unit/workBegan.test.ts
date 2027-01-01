// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The day the work of each item of a plan began: counted before anything is left out for the reader, and told to all. */
import assert from 'node:assert/strict';
import type { GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { buildPlan } from '../../src/domain/plan.ts';
import { planSeen } from '../../src/domain/seen.ts';
import type { LoggedTime, SourcedTask } from '../../src/domain/tasks.ts';
import { makeBeginning, makeSourced } from '../begun.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { rightsByEach } from '../rights.ts';
import { sources } from '../support.ts';

/** The day each item of the plan of these tasks began, by its key. */
function beganIn(tasks: readonly SourcedTask[]): unknown {
  return Object.fromEntries(buildPlan(sources({ tasks })).items.map(({ key, began }) => [key, began]));
}

/** An hour of Dana's on this day. */
function makeHour(date: string | null, over: Partial<LoggedTime> = {}): LoggedTime {
  return { person: 'dev-1', date, seconds: 3600, ...over };
}

/** Taken into work on 4 Dec 2026. */
const TAKEN = { on: '2026-12-04', from: 'todo', to: 'progress' } as const;

test('a task of the tests was made to be done, never moved, and nobody said its days', () => {
  assert.deepEqual(makeBeginning(), { made: '2026-11-01', madeAs: 'todo', moves: [], said: null });
  const { item, ...beside } = makeSourced();
  assert.deepEqual(
    [item.key, item.type, beside],
    ['X-1', 'task', { project: 'Lumen', people: [], logged: [], beginning: makeBeginning() }],
  );
});

test('AC2: every item of the plan says the day its work began, a milestone too, or that none is known', () => {
  const tasks = [
    makeSourced({ key: 'X-1', type: 'epic' }, { beginning: makeBeginning({ madeAs: 'progress' }) }),
    makeSourced({ key: 'X-2', parent: 'X-1' }, { beginning: makeBeginning({ moves: [TAKEN] }) }),
    makeSourced({ key: 'X-3' }),
  ];
  assert.deepEqual(beganIn(tasks), { 'X-1': '2026-11-01', 'X-2': '2026-12-04', 'X-3': null });
});

test('AC2: its first hours are the first of those the plan holds, whoever logged them and in whatever order', () => {
  const logged = [makeHour('2026-12-03'), makeHour('2026-12-01', { person: 'dev-2' }), makeHour('2026-12-02')];
  const uncounted = [makeHour(null), makeHour('2026-11-20', { seconds: 0 }), makeHour('2026-11-21', { person: null })];
  const tasks = [
    makeSourced({ key: 'X-1' }, { logged: [...logged, ...uncounted], beginning: makeBeginning({ moves: [TAKEN] }) }),
    makeSourced({ key: 'X-2' }, { logged: uncounted }),
  ];
  assert.deepEqual(beganIn(tasks), { 'X-1': '2026-12-01', 'X-2': null });
});

test('AC2: a day a person said stands over the one counted', () => {
  const beginning = makeBeginning({ moves: [TAKEN], said: '2026-10-05' });
  assert.deepEqual(beganIn([makeSourced({}, { beginning, logged: [makeHour('2026-09-01')] })]), {
    'X-1': '2026-10-05',
  });
});

/** What is known of a task, the hours on it and the day it closed, and the day its work began as the plan of 3 Dec tells. */
const COUNTED: readonly (readonly [string, SourcedTask, string | null])[] = [
  [
    'made finished with hours logged after it closed',
    makeSourced(
      { closed: '2026-12-01' },
      { beginning: makeBeginning({ madeAs: 'done' }), logged: [makeHour('2026-12-02')] },
    ),
    '2026-12-01',
  ],
  [
    'closed before the move that tells it was done',
    makeSourced(
      { closed: '2026-11-28' },
      { beginning: makeBeginning({ moves: [{ on: '2026-12-02', from: 'todo', to: 'done' }] }) },
    ),
    '2026-11-28',
  ],
  [
    'closed after its work began',
    makeSourced({ closed: '2026-12-02' }, { logged: [makeHour('2026-12-01')] }),
    '2026-12-01',
  ],
  [
    'closed before the day a person said it began',
    makeSourced({ closed: '2026-11-28' }, { beginning: makeBeginning({ said: '2026-12-01' }) }),
    '2026-12-01',
  ],
  ['with hours of a day to come alone', makeSourced({}, { logged: [makeHour('2026-12-04')] }), null],
  ['with hours of today', makeSourced({}, { logged: [makeHour('2026-12-03'), makeHour('2026-12-04')] }), '2026-12-03'],
];

test.each(COUNTED)('AC2: work of a task %s began no later than it can have', (_name, task, began) => {
  assert.deepEqual(beganIn([task]), { 'X-1': began });
});

/** A plan of a milestone and a task of Dana's under it, both begun, with an hour on each. */
function makeBegunPlan(): GanttPlan {
  return makeEmptyPlan({
    items: [
      makeMilestone({ key: 'AC-1', began: '2026-11-03' }),
      makeMilestone({ key: 'AC-2', type: 'task', epic: 'AC-1', assignee: 'dev-1', began: '2026-11-05' }),
    ],
    worklogs: [
      { person: 'dev-2', date: '2026-11-03', hours: 1, key: 'AC-1' },
      { person: 'dev-2', date: '2026-11-05', hours: 1, key: 'AC-2' },
    ],
  });
}

test('AC2: one sent their own tasks alone is told the same days, with no hours of anybody else and no history', () => {
  const plan = makeBegunPlan();
  const rights = rightsByEach([[{ tasks: { do: ['see'], whose: 'own' } }, ['site']]], plan, 'dev-1');
  const sent = planSeen(plan, { rights, team: new Set() });
  assert.deepEqual(
    sent.items.map(({ key, created, began }) => [key, created, began]),
    [
      ['AC-1', null, '2026-11-03'],
      ['AC-2', '2026-11-01', '2026-11-05'],
    ],
  );
  assert.deepEqual(sent.worklogs, []);
});
