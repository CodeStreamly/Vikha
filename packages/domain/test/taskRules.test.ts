// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rules of a task's form: what is wrong with a draft, what each level and status keeps of it, what a change differs
 * in, how a meaning and a level are drawn, and when an estimate is fixed.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { TaskDraft } from '../src/task.ts';
import {
  drawnMeaning,
  drawnType,
  EMPTY_TASK,
  hoursLeft,
  isBeforeStart,
  isEstimateFixed,
  TASK_FIELDS,
  taskChanged,
  taskKept,
  taskProblems,
  type TaskProblem,
} from '../src/taskRules.ts';
import { WORK_LEVELS, WORK_MEANINGS, type WorkLevel, type WorkMeaning } from '../src/work.ts';
import { USUAL_WORK } from '../src/workRules.ts';
import { makeDraft, makeEstimated, makeFullDraft } from './tasks.ts';

test('a draft of the tests says a title, a place, a type and a status, and the full one everything', () => {
  const said = { title: 'Checkout', project: 'site', kind: 'task', state: 'todo' };
  assert.deepEqual(makeDraft(), { ...EMPTY_TASK, ...said, priority: 'normal' });
  assert.deepEqual(taskChanged(EMPTY_TASK, makeFullDraft()), [...TASK_FIELDS]);
});

test('every field of the form has its place in a history', () => {
  assert.deepEqual(TASK_FIELDS.toSorted(), Object.keys(EMPTY_TASK).toSorted());
});

/** What is said wrong, on which level, and what is found. */
const WRONG: readonly (readonly [string, Partial<TaskDraft>, WorkLevel, TaskProblem])[] = [
  ['no title', { title: ' ' }, 'task', { title: 'empty' }],
  ['no project', { project: null }, 'task', { project: 'empty' }],
  ['a task under a task that stands alone', {}, 'sub', { parent: 'empty' }],
  ['a due day before the start', { start: '2026-12-08', due: '2026-12-07' }, 'task', { due: 'beforeStart' }],
  [
    'limits the other way round',
    { notBefore: '2026-12-08', notAfter: '2026-12-07' },
    'over',
    { notAfter: 'beforeNotBefore' },
  ],
  ['fewer hours than none', { estimate: -1, parent: 'AC-2' }, 'sub', { estimate: 'number' }],
  ['hours that are no number', { estimate: Number.NaN, parent: 'AC-2' }, 'sub', { estimate: 'number' }],
  ['fewer hours left than none', { remaining: -0.5, parent: 'AC-2' }, 'sub', { remaining: 'number' }],
  ['a block of itself', { blocks: ['AC-3', 'AC-1'] }, 'task', { blocks: 'self' }],
  ['a label longer than one may be', { labels: ['Launch', 'x'.repeat(41)] }, 'task', { labels: 'long' }],
  ['two things at once', { title: '', project: null }, 'over', { title: 'empty', project: 'empty' }],
];

for (const [name, said, level, found] of WRONG) {
  test(`AC6: ${name} is told by its field`, () => {
    assert.deepEqual(taskProblems(makeDraft(said), level, 'AC-1'), found);
  });
}

/** What nothing is wrong with. */
const RIGHT: readonly (readonly [string, Partial<TaskDraft>, WorkLevel])[] = [
  ['a milestone alone', {}, 'over'],
  ['a task alone', {}, 'task'],
  ['a sub-task under a task', { parent: 'AC-2' }, 'sub'],
  ['a task of one day', { start: '2026-12-07', due: '2026-12-07' }, 'task'],
  ['limits of one day', { notBefore: '2026-12-07', notAfter: '2026-12-07' }, 'task'],
  ['a start alone', { start: '2026-12-07' }, 'task'],
  ['no hours at all', { estimate: 0, remaining: 0, parent: 'AC-2' }, 'sub'],
  ['a block of another', { blocks: ['AC-3'] }, 'task'],
  ['a long label where none is kept', { labels: ['x'.repeat(41)] }, 'over'],
  ['a label as long as one may be', { labels: ['x'.repeat(40)] }, 'task'],
];

for (const [name, said, level] of RIGHT) {
  test(`${name} may be kept`, () => {
    assert.deepEqual(taskProblems(makeDraft(said), level, 'AC-1'), {});
  });
}

test('a task to make blocks no key of its own', () => {
  assert.deepEqual(taskProblems(makeDraft({ blocks: ['AC-1'] }), 'task', null), {});
});

/** The fields each level has no place for. */
const LEFT_OUT: Readonly<Record<WorkLevel, readonly (keyof TaskDraft)[]>> = {
  over: ['parent', 'priority', 'labels', 'estimate', 'remaining', 'ai', 'criteria', 'repo', 'components', 'agents'],
  task: ['owner', 'estimate', 'remaining'],
  sub: ['priority', 'labels', 'owner', 'criteria', 'repo', 'components', 'agents'],
};

for (const level of WORK_LEVELS) {
  test(`AC2: all said of a task of the level ${level} is kept but what the level has no place for`, () => {
    const kept = taskKept(makeFullDraft(), level, 'blocked');
    assert.deepEqual(taskChanged(makeFullDraft(), kept).toSorted(), LEFT_OUT[level].toSorted());
    assert.deepEqual([...new Set(LEFT_OUT[level].map((field) => kept[field]))], [null]);
  });
}

for (const means of WORK_MEANINGS) {
  test(`what blocks a task is ${means === 'blocked' ? 'kept' : 'let go'} in a status that means ${means}`, () => {
    const expected = means === 'blocked' ? 'The bank' : null;
    assert.equal(taskKept(makeFullDraft({ blockedNote: ' The bank ' }), 'task', means).blockedNote, expected);
  });
}

test('AC2: words are kept without the spaces around them, and spaces alone are nothing', () => {
  const said = { title: ' Pay ', description: ' Cards ', repo: ' ', criteria: [' It pays ', ' '] };
  const kept = taskKept(makeDraft({ ...said, components: [' '], blockedNote: ' ' }), 'task', 'blocked');
  assert.deepEqual(kept, makeDraft({ title: 'Pay', description: 'Cards', criteria: ['It pays'] }));
});

test('what nobody said of a task stays unsaid', () => {
  assert.deepEqual(taskKept(makeDraft(), 'task', 'blocked'), makeDraft());
});

test('#808 AC3: a task keeps the priority chosen for it, whichever it is, and one nobody chose stays for its project to say', () => {
  const kept = [null, 'critical', 'low'].map((priority) => taskKept(makeDraft({ priority }), 'task', 'todo').priority);
  assert.deepEqual(kept, [null, 'critical', 'low']);
});

test('#492 AC2: a label is kept once, without the spaces around it, and no label is none', () => {
  const kept = [[' Client  feedback ', 'client feedback'], [' '], []].map(
    (labels) => taskKept(makeDraft({ labels }), 'task', 'todo').labels,
  );
  assert.deepEqual(kept, [['Client feedback'], null, null]);
});

test('a task blocks another once, however often it is said', () => {
  assert.deepEqual(taskKept(makeDraft({ blocks: ['AC-3', 'AC-2', 'AC-3'] }), 'task', 'todo').blocks, ['AC-3', 'AC-2']);
});

test('AC3: what a change differs in is told in the order of a history', () => {
  const now = makeDraft({ due: '2026-12-11', title: 'Pay', state: 'done', blocks: ['AC-3'] });
  assert.deepEqual(taskChanged(makeDraft(), now), ['title', 'state', 'due', 'blocks']);
  assert.deepEqual(taskChanged(now, now), []);
});

/** How the chart draws each meaning: the status, the category and the column. */
const DRAWN = [
  ['backlog', 'To Do', 'todo', 'backlog'],
  ['todo', 'To Do', 'todo', null],
  ['progress', 'In Progress', 'progress', null],
  ['review', 'In Review', 'progress', null],
  ['waiting', 'In Progress', 'progress', 'waiting'],
  ['blocked', 'Blocked', 'progress', null],
  ['done', 'Done', 'done', null],
  ['canceled', 'Canceled', 'done', null],
] as const;

test('AC5: every meaning is drawn', () => {
  assert.deepEqual(
    DRAWN.map(([means]) => means),
    [...WORK_MEANINGS],
  );
});

for (const [means, status, cat, column] of DRAWN) {
  test(`AC5: a status that means ${means} is drawn by its meaning`, () => {
    assert.deepEqual(drawnMeaning(means), { status, cat, column });
    assert.equal(isBeforeStart(means), cat === 'todo');
  });
}

test('a type of the workspace’s own is drawn by its level, one it started with as itself', () => {
  assert.deepEqual(
    WORK_LEVELS.map((level) => drawnType('own-type', level)),
    ['epic', 'task', 'subtask'],
  );
  assert.deepEqual(
    USUAL_WORK.types.map(({ id, level }) => drawnType(id, level)),
    ['epic', 'story', 'task', 'bug', 'subtask'],
  );
});

/** An estimate, the day it was fixed, the status's meaning, and whether it is fixed. */
const FIXED: readonly (readonly [number | null, string | null, WorkMeaning, boolean])[] = [
  [8, null, 'todo', false],
  [8, null, 'backlog', false],
  [8, null, 'progress', true],
  [null, null, 'progress', false],
  [8, '2026-12-03', 'todo', true],
];

for (const [estimate, estimateAt, means, isFixed] of FIXED) {
  test(`an estimate of ${String(estimate)} fixed ${String(estimateAt)} in ${means} may ${isFixed ? 'not ' : ''}change`, () => {
    assert.equal(isEstimateFixed({ estimate, estimateAt, means }), isFixed);
  });
}

/** An estimate, what is said to be left, the hours spent, the status's meaning, and what is left. */
const LEFT: readonly (readonly [number | null, number | null, number | null, WorkMeaning, number | null])[] = [
  [8, 3, 1, 'progress', 3],
  [8, 0, null, 'progress', 0],
  [8, null, null, 'progress', 8],
  [8, null, 1.25, 'progress', 6.8],
  [8, null, 9, 'done', 0],
  [8, null, null, 'todo', null],
  [null, null, 2, 'progress', null],
];

for (const [estimate, remaining, spent, means, left] of LEFT) {
  test(`${String(estimate)} hours, ${String(remaining)} said left and ${String(spent)} spent in ${means} leave ${String(left)}`, () => {
    assert.equal(hoursLeft(makeEstimated({ estimate, remaining, spent, means })), left);
  });
}

test('an estimate taken away after the work started with it leaves nothing', () => {
  const task = makeEstimated({ estimate: null, spent: 2, estimateAt: '2026-12-03' });
  assert.equal(hoursLeft(task), 0);
});
