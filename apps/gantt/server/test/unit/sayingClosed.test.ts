// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day a task closed said alone: it is kept, and a beginning Vikha counted follows it, never after the closing; refused
 * only before the beginning a person said.
 */
import assert from 'node:assert/strict';
import type { FieldChange, IsoDate, TaskChange, TaskChanging, WorkMeaning } from '@vikha/domain';
import { test } from 'vitest';
import { USUAL_KEPT, type RankedWork } from '../../src/domain/keptWork.ts';
import { movedTasks } from '../../src/domain/movedTasks.ts';
import type { OwnTask } from '../../src/domain/ownTasks.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import { changedTask } from '../../src/domain/savingTasks.ts';
import { sourcedOwn } from '../../src/domain/sourcedOwn.ts';
import { makeHarbor } from '../ownProjects.ts';
import {
  makeChangeMade,
  makeHeldTasks,
  makeMoved,
  makeOwnTask,
  makeTaskChanging,
  makeTaskSaver,
  makeTold,
} from '../ownTasks.ts';
import { sources } from '../support.ts';

/** A task with what was done to it. */
type Told = readonly [task: OwnTask, history: readonly TaskChange[]];

/** The task and its history once these fields are asked of it. */
function savedOn([task, history]: Told, asked: TaskChanging['task']): Told {
  const held = { ...makeHeldTasks([task]), historyOf: () => history };
  const { tasks, lines } = changedTask(held, { ...makeTaskChanging({}, asked), key: task.key }, makeTaskSaver());
  return [tasks[0] ?? task, [...history, ...lines.map(({ change }) => change)]];
}

/** The day its work began that was said, then the two days the plan tells of it. */
function daysOf([task, history]: Told): readonly (IsoDate | null | undefined)[] {
  const tasks = sourcedOwn({ tasks: [makeTold(task, { history })], work: USUAL_KEPT });
  const [item] = buildPlan(sources({ tasks, known: [makeHarbor()] })).items;
  return [task.beganSaid, item?.began, item?.closed];
}

/** A task to be done, with nothing done to it. */
const makeUntouched = (): Told => [makeOwnTask('ACME-1'), []];

test('AC3: a task done straight from to do keeps the day it is said to have closed, and began that day', () => {
  assert.deepEqual(daysOf(savedOn(makeUntouched(), { state: 'done', closed: '2026-10-09' })), [
    null,
    '2026-10-09',
    '2026-10-09',
  ]);
  const later = savedOn(savedOn(makeUntouched(), { state: 'done' }), { closed: '2026-10-09' });
  assert.deepEqual(daysOf(later), [null, '2026-10-09', '2026-10-09']);
  assert.deepEqual(daysOf(savedOn(later, { closed: null })), [null, '2026-12-03', '2026-12-03']);
});

test('AC3: a task cancelled before anybody took it keeps the day it is said to have closed, and never began', () => {
  assert.deepEqual(daysOf(savedOn(makeUntouched(), { state: 'canceled', closed: '2026-10-09' })), [
    null,
    null,
    '2026-10-09',
  ]);
  const later = savedOn(savedOn(makeUntouched(), { state: 'canceled' }), { closed: '2026-10-09' });
  assert.deepEqual(daysOf(later), [null, null, '2026-10-09']);
});

/** What was done to a task that Vikha saw worked on since 2 Dec 2026, and is done now. */
const WORKED: readonly (readonly [string, readonly FieldChange[]])[] = [
  ['finished from work', [makeMoved('todo', 'progress', '2026-12-02T10:00'), makeMoved('progress', 'done')]],
  [
    'finished while it was blocked',
    [
      makeMoved('todo', 'progress', '2026-12-02T10:00'),
      makeMoved('progress', 'blocked', '2026-12-02T12:00'),
      makeMoved('blocked', 'done'),
    ],
  ],
];

test.each(WORKED)('AC3: closed before the work was seen, a task %s began on the day it closed', (_name, history) => {
  const task = makeOwnTask('ACME-1', { state: 'done' }, { closed: '2026-12-03' });
  assert.deepEqual(daysOf(savedOn([task, history], { closed: '2026-12-01' })), [null, '2026-12-01', '2026-12-01']);
  assert.deepEqual(daysOf(savedOn([task, history], { closed: '2026-12-02' })), [null, '2026-12-02', '2026-12-02']);
});

test('AC3: a closing said before the beginning a person said is refused', () => {
  const said = savedOn(savedOn(makeUntouched(), { state: 'done' }), { began: '2026-12-02' });
  assert.throws(() => savedOn(said, { closed: '2026-10-09' }), { field: 'closed', kind: 'beforeBegan' });
});

/** The usual lists, their status «done» meaning this. */
function meantAs(means: WorkMeaning): RankedWork {
  const statuses = USUAL_KEPT.statuses.map((one) => (one.id === 'done' ? { ...one, means } : one));
  return { ...USUAL_KEPT, statuses };
}

/** The task and its history once the status it stands in, «done», came from one meaning to another on this day. */
function meantAnew([task, history]: Told, was: WorkMeaning, now: WorkMeaning, day: IsoDate): Told {
  const lists = { before: meantAs(was), after: meantAs(now), to: null };
  const { tasks, lines } = movedTasks([task], lists, makeChangeMade({ at: `${day}T10:00` }));
  return [tasks[0] ?? task, [...history, ...lines.map(({ change }) => change)]];
}

test('AC3: a closing given back is the later one, where the status alone meant work between the two', () => {
  const said: TaskChange = { field: 'closed', from: '2026-11-20', to: '2026-10-09', ...makeChangeMade() };
  const closed: Told = [
    makeOwnTask('ACME-1', { state: 'done' }, { closed: '2026-10-09' }),
    [makeMoved('progress', 'done', '2026-11-20T10:00'), said],
  ];
  const again = meantAnew(meantAnew(closed, 'done', 'review', '2026-12-01'), 'review', 'done', '2026-12-03');
  assert.deepEqual(daysOf(savedOn(again, { closed: null })), [null, '2026-11-20', '2026-12-03']);
});
