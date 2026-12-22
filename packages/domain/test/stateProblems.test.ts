// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of how tasks are kept, on Thursday 3 Dec 2026: each kind told once, and each edge where it is none.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttItem, Worklog } from '../src/plan.ts';
import { factsOf } from '../src/planFacts.ts';
import type { Problem } from '../src/problem.ts';
import { duplicates, stateProblems } from '../src/stateProblems.ts';
import { makePlan, makeProblem, makeWork, makeWorklog } from './plans.ts';

/** The problems of the first of these tasks, on a plan of them all with these hours logged. */
function problemsAmong(items: readonly [GanttItem, ...GanttItem[]], worklogs: Worklog[] = []): Problem[] {
  return stateProblems(items[0], factsOf(makePlan({ items: [...items], worklogs })));
}

/** Milestone «Launch», done. */
function makeDoneLaunch(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', cat: 'done', status: 'Done', ...over });
}

/** A sub-task of the default work, in progress. */
function makeBelow(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-2', type: 'subtask', parent: 'AC-1', ...over });
}

test('open work with an estimate and nothing under it has no problem', () => {
  assert.deepEqual(problemsAmong([makeWork()]), []);
});

test('AC3: a milestone done over open work is epicDoneOpen, with how much is open and its first three keys', () => {
  const open = ['AC-1', 'AC-2', 'AC-3', 'AC-4'].map((key) => makeWork({ key, epic: 'AC-9' }));
  const args = { ms: 'Launch', n: 4, keys: 'AC-1, AC-2, AC-3' };
  assert.deepEqual(problemsAmong([makeDoneLaunch(), ...open]), [
    { id: 'epicDoneOpen:AC-9', rule: 'epicDoneOpen', msg: 'epicDoneOpen', key: 'AC-9', project: 'site', args },
  ]);
});

test('a sub-task, done or canceled work and work of another milestone do not hold a done milestone open', () => {
  const under = [
    { type: 'subtask' },
    { cat: 'done' },
    { status: 'Canceled' },
    { epic: 'AC-8' },
  ] satisfies Partial<GanttItem>[];
  const found = under.map((over) => problemsAmong([makeDoneLaunch(), makeWork({ epic: 'AC-9', ...over })]));
  const [open, task] = [makeDoneLaunch({ cat: 'progress' }), makeDoneLaunch({ type: 'task' })];
  const held = [open, task].map((item) => problemsAmong([item, makeWork({ epic: 'AC-9' })]));
  assert.deepEqual(
    [found, held],
    [
      [[], [], [], []],
      [[], []],
    ],
  );
});

/** Work that closed on this day. */
function makeClosed(closed: string | null, over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ cat: 'done', status: 'Done', closed, ...over });
}

test('AC3: work closed in the last thirty days with no hours on it is doneNoHours', () => {
  assert.deepEqual(problemsAmong([makeClosed('2026-11-03')]), [
    makeProblem('doneNoHours', { args: { date: '2026-11-03' } }),
  ]);
});

test('a milestone, open work, and work closed earlier or on a day nobody knows are not asked for hours', () => {
  const tasks = [
    makeClosed('2026-12-01', { type: 'epic' }),
    makeClosed('2026-12-01', { cat: 'progress' }),
    makeClosed('2026-11-02'),
    makeClosed(null),
  ];
  assert.deepEqual(
    tasks.map((task) => problemsAmong([task])),
    [[], [], [], []],
  );
});

test('hours on the work or right under it are enough; hours on other work, or none written, are not', () => {
  const below = makeBelow({ cat: 'done' });
  const counts = [
    [makeWorklog()],
    [makeWorklog({ key: 'AC-2' })],
    [makeWorklog({ key: 'AC-7' })],
    [makeWorklog({ hours: 0 })],
  ].map((logs) => problemsAmong([makeClosed('2026-12-01'), below], logs).length);
  assert.deepEqual(counts, [0, 0, 1, 1]);
});

test('AC3: a sub-task with most of its hours not its assignee’s is hoursElsewhere, told with who logged the most', () => {
  const logs = [
    makeWorklog({ key: 'AC-2', hours: 3 }),
    makeWorklog({ key: 'AC-2', hours: 2, person: 'omar' }),
    makeWorklog({ key: 'AC-2', hours: 1.11, person: 'nadia' }),
    makeWorklog({ key: 'AC-2', hours: 1.11, person: 'nadia' }),
  ];
  const args = { person: 'nadia', assignee: 'dana', hours: 4.2, total: 7.2 };
  assert.deepEqual(problemsAmong([makeBelow()], logs), [
    { id: 'hoursElsewhere:AC-2', rule: 'hoursElsewhere', msg: 'hoursElsewhere', key: 'AC-2', project: 'site', args },
  ]);
});

test('half the hours, all the assignee’s, none, a task’s and a sub-task’s of nobody are not elsewhere', () => {
  const mine = makeWorklog({ key: 'AC-2' });
  const theirs = makeWorklog({ key: 'AC-2', person: 'omar' });
  const counts = [
    problemsAmong([makeBelow()], [mine, theirs]),
    problemsAmong([makeBelow()], [mine]),
    problemsAmong([makeBelow()], []),
    problemsAmong([makeWork({ key: 'AC-2' })], [theirs]),
    problemsAmong([makeBelow({ assignee: null })], [theirs]),
    problemsAmong([makeBelow()], [theirs]),
  ].map(({ length }) => length);
  assert.deepEqual(counts, [0, 0, 0, 0, 0, 1]);
});

test('AC3: a task done over an open sub-task, or open over sub-tasks all done, is parentMismatch', () => {
  const told = { rule: 'parentMismatch', key: 'AC-1', project: 'site', args: {} };
  const done = makeWork({ cat: 'done' });
  const below = [makeBelow({ cat: 'done' }), makeBelow({ key: 'AC-3' })];
  assert.deepEqual(
    [problemsAmong([done, ...below]), problemsAmong([makeWork(), makeBelow({ cat: 'done' })])],
    [
      [{ id: 'parentMismatch:AC-1:doneOpenSub', msg: 'doneOpenSub', ...told }],
      [{ id: 'parentMismatch:AC-1:subsDoneOpen', msg: 'subsDoneOpen', ...told }],
    ],
  );
});

test('sub-tasks that agree with their task, canceled ones, and those of a milestone or a sub-task are no mismatch', () => {
  const [open, done, canceled] = [makeBelow(), makeBelow({ cat: 'done' }), makeBelow({ status: 'Canceled' })];
  const found = [
    problemsAmong([makeWork(), open, makeBelow({ key: 'AC-3', cat: 'done' })]),
    problemsAmong([makeWork({ cat: 'done' }), done]),
    problemsAmong([makeWork({ cat: 'done' }), canceled]),
    problemsAmong([makeWork(), { ...canceled, cat: 'done' }]),
    problemsAmong([makeWork({ type: 'epic' }), done]),
    problemsAmong([makeWork({ type: 'subtask' }), done]),
  ];
  assert.deepEqual(found, [[], [], [], [], [], []]);
});

test('AC3: a sub-task in work with no estimate is noEstimate', () => {
  assert.deepEqual(problemsAmong([makeBelow({ estimate: null })]), [
    { id: 'noEstimate:AC-2', rule: 'noEstimate', msg: 'noEstimate', key: 'AC-2', project: 'site', args: {} },
  ]);
});

test('an estimate of nothing, a task, a sub-task not in work, and one that gathers meetings need no estimate', () => {
  const none = { estimate: null };
  const tasks = [
    makeBelow({ estimate: 0 }),
    makeWork(none),
    makeBelow({ ...none, cat: 'todo' }),
    makeBelow({ ...none, title: 'December — Meetings' }),
  ];
  const found = tasks.flatMap((task) => problemsAmong([task]));
  assert.deepEqual(found, []);
  assert.equal(problemsAmong([makeBelow({ ...none, title: 'December — Meetings notes' })]).length, 1);
});

/** Open work «Checkout» with this key, made on this day. */
function makeMade(key: string, created: string | null, over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key, created, ...over });
}

test('AC3: work made a week after open work of the same title is duplicate of the first, whichever comes first in the plan', () => {
  const again = makeMade('AC-2', '2026-11-08', { title: ' checkOut' });
  const late = makeMade('AC-3', '2026-11-20');
  const told = { rule: 'duplicate', msg: 'duplicate', project: 'site' };
  const first = { of: 'AC-1', date: '2026-11-01' };
  assert.deepEqual(duplicates([late, again, makeMade('AC-1', '2026-11-01')]), [
    { id: 'duplicate:AC-2', key: 'AC-2', args: { ...first, title: ' checkOut' }, ...told },
    { id: 'duplicate:AC-3', key: 'AC-3', args: { ...first, title: 'Checkout' }, ...told },
  ]);
});

test('work made within the week, of another title or project, with no day, a milestone, a sub-task and done work are not', () => {
  const others = [
    makeMade('AC-2', '2026-11-07'),
    makeMade('AC-3', '2026-11-20', { title: 'Basket' }),
    makeMade('AC-4', '2026-11-20', { project: 'app' }),
    makeMade('AC-5', null),
    makeMade('AC-6', '2026-11-20', { type: 'epic' }),
    makeMade('AC-7', '2026-11-20', { type: 'subtask' }),
    makeMade('AC-8', '2026-11-20', { cat: 'done' }),
    makeMade('AC-9', '2026-11-01', { title: 'Strasse' }),
    makeMade('AC-10', '2026-11-20', { title: 'Straße' }),
  ];
  assert.deepEqual(duplicates([makeMade('AC-1', '2026-11-01'), ...others]), []);
});
