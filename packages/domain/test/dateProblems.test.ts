// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of a task's days on Thursday 3 Dec 2026: each kind told once with its days, and each edge where it is none.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dateProblems } from '../src/dateProblems.ts';
import type { GanttItem, GanttPlan } from '../src/plan.ts';
import { factsOf } from '../src/planFacts.ts';
import type { Problem } from '../src/problem.ts';
import type { ProblemSettings } from '../src/problemSettings.ts';
import { TIME_OFF_STATES, type TimeOffState } from '../src/timeOff.ts';
import { makeLoadRules, makePlan, makeProblem, makeProblemSettings, makeTimeOff, makeWork } from './plans.ts';

/** The problems of the first of these tasks, on a plan of them all. */
function problemsAmong(
  items: readonly [GanttItem, ...GanttItem[]],
  { plan = {}, settings = {} }: { plan?: Partial<GanttPlan>; settings?: Partial<ProblemSettings> } = {},
): Problem[] {
  return dateProblems(items[0], [factsOf(makePlan({ ...plan, items: [...items] })), makeProblemSettings(settings)]);
}

/** Milestone «Launch», due on 10 Dec 2026. */
function makeLaunch(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', due: '2026-12-10', assignee: null, ...over });
}

/** How many problems each of these tasks has, beside the others given. */
function countsOf(tasks: readonly GanttItem[], others: readonly GanttItem[] = []): number[] {
  return tasks.map((task) => problemsAmong([task, ...others]).length);
}

test('work on its days, its assignee there, under a milestone that ends the same day, has no problem', () => {
  assert.deepEqual(problemsAmong([makeWork({ epic: 'AC-9' }), makeLaunch({ due: '2026-12-11' })]), []);
});

test('AC3: a task due after its milestone is afterMilestone', () => {
  const args = { due: '2026-12-11', ms: 'Launch', msDue: '2026-12-10' };
  assert.deepEqual(problemsAmong([makeWork({ epic: 'AC-9' }), makeLaunch()]), [
    { id: 'afterMilestone:AC-1', rule: 'afterMilestone', msg: 'afterMilestone', key: 'AC-1', project: 'site', args },
  ]);
});

test('a sub-task, a task with no due day, and one of a milestone with no end or no due day are not after it', () => {
  const [task, noDay] = [makeWork({ epic: 'AC-9' }), makeWork({ epic: 'AC-9', due: null })];
  const subtask = makeWork({ epic: 'AC-9', type: 'subtask' });
  assert.deepEqual(
    [
      countsOf([subtask, noDay], [makeLaunch()]),
      countsOf([task], [makeLaunch({ loe: true })]),
      countsOf([task], [makeLaunch({ due: null })]),
      countsOf([task]),
    ],
    [[0, 0], [0], [0], [0]],
  );
});

test('AC3: a sub-task due after its parent is afterParent', () => {
  const subtask = makeWork({ type: 'subtask', parent: 'AC-2' });
  const args = { due: '2026-12-11', parent: 'AC-2', parentDue: '2026-12-10' };
  assert.deepEqual(problemsAmong([subtask, makeWork({ key: 'AC-2', due: '2026-12-10' })]), [
    { id: 'afterParent:AC-1', rule: 'afterParent', msg: 'afterParent', key: 'AC-1', project: 'site', args },
  ]);
});

test('a task under a parent, a sub-task due with its parent, and one whose parent has no day or is unknown are not after it', () => {
  const subtask = makeWork({ type: 'subtask', parent: 'AC-2' });
  const parent = makeWork({ key: 'AC-2', due: '2026-12-10' });
  assert.deepEqual(
    [
      countsOf(
        [makeWork({ parent: 'AC-2' }), makeWork({ type: 'subtask', parent: 'AC-2', due: '2026-12-10' })],
        [parent],
      ),
      countsOf([subtask], [{ ...parent, due: null }]),
      countsOf([subtask]),
    ],
    [[0, 0], [0], [0]],
  );
});

test('AC3: a task that starts before each open blocker has ended is beforeBlocker, a problem of its own for each', () => {
  const blockers = [
    makeWork({ key: 'AC-2', due: '2026-12-07', blocks: ['AC-1'] }),
    makeWork({ key: 'AC-3', due: '2026-12-09', blocks: ['AC-4', 'AC-1'] }),
  ];
  const late = (blocker: string, blockerDue: string): Problem =>
    makeProblem('beforeBlocker', {
      ...{ id: `beforeBlocker:AC-1:${blocker}`, args: { start: '2026-12-07', blocker, blockerDue } },
    });
  assert.deepEqual(problemsAmong([makeWork(), ...blockers]), [late('AC-2', '2026-12-07'), late('AC-3', '2026-12-09')]);
});

test('a blocker ended before the start, with no due day, done or canceled holds nobody', () => {
  const blockers = [
    { due: '2026-12-06' },
    { due: null },
    { cat: 'done', status: 'Done' },
    { status: 'Canceled' },
    { blocks: ['AC-3'] },
  ] satisfies Partial<GanttItem>[];
  const counts = blockers.map((over) =>
    problemsAmong([makeWork(), makeWork({ key: 'AC-2', blocks: ['AC-1'], ...over })]),
  );
  assert.deepEqual(counts, [[], [], [], [], []]);
});

test('a sub-task and a task with no start are never before their blocker', () => {
  const blocker = makeWork({ key: 'AC-2', blocks: ['AC-1'] });
  assert.deepEqual(countsOf([makeWork({ type: 'subtask' }), makeWork({ start: null })], [blocker]), [0, 0]);
});

test('#444 AC8: a milestone renamed is told under its present name, and stays the same problem', () => {
  const told = ['Launch', 'Go live'].map((title) => problemsAmong([makeLaunch({ due: null, title })])[0]);
  assert.deepEqual(
    told.map((problem) => [problem?.id, problem?.args]),
    [
      ['noMilestoneDate:AC-9', { ms: 'Launch' }],
      ['noMilestoneDate:AC-9', { ms: 'Go live' }],
    ],
  );
});

test('AC3: a milestone with no due day is noMilestoneDate', () => {
  const problem = {
    ...{ id: 'noMilestoneDate:AC-9', rule: 'noMilestoneDate', msg: 'noMilestoneDate' },
    ...{ key: 'AC-9', project: 'site', args: { ms: 'Launch' } },
  };
  assert.deepEqual(problemsAmong([makeLaunch({ due: null })]), [problem]);
});

test('#444 AC1: work and a milestone that are done raise nothing about their days', () => {
  const done = { cat: 'done', status: 'Done' } as const;
  const [milestone, parent] = [makeLaunch(), makeWork({ key: 'AC-3', due: '2026-12-08' })];
  const blocker = makeWork({ key: 'AC-2', blocks: ['AC-1'] });
  assert.deepEqual(
    [
      countsOf([makeWork({ epic: 'AC-9', ...done })], [milestone]),
      countsOf([makeWork({ type: 'subtask', parent: 'AC-3', ...done })], [parent]),
      countsOf([makeWork(done)], [blocker]),
      countsOf([makeLaunch({ due: null, ...done })]),
    ],
    [[0], [0], [0], [0]],
  );
});

test('a milestone with a due day, one that runs without end, and a task with no due day are not noMilestoneDate', () => {
  assert.deepEqual(countsOf([makeLaunch(), makeLaunch({ due: null, loe: true }), makeWork({ due: null })]), [0, 0, 0]);
});

test('a milestone of a project Settings runs without end needs no due day; one of a dated project or of none does', () => {
  const settings = { ongoing: new Set(['site']) };
  const milestones = ['site', 'app', null].map((project) => makeLaunch({ due: null, project }));
  const told = milestones.map((milestone) => problemsAmong([milestone], { settings }).map(({ rule }) => rule));
  assert.deepEqual(told, [[], ['noMilestoneDate'], ['noMilestoneDate']]);
});

test('a day someone did set in a project without end still counts: past it is overdue, work after it is told', () => {
  const settings = { ongoing: new Set(['site']) };
  const late = makeLaunch({ due: '2026-12-02', start: null });
  const told = [
    problemsAmong([late], { settings }),
    problemsAmong([makeWork({ epic: 'AC-9' }), makeLaunch()], { settings }),
  ];
  assert.deepEqual(
    told.map((problems) => problems.map(({ rule }) => rule)),
    [['overdue'], ['afterMilestone']],
  );
});

test('AC3: a task whose due day has passed is overdue, told with its status', () => {
  const late = makeWork({ start: null, due: '2026-12-02', status: 'In Review' });
  const args = { due: '2026-12-02', status: 'In Review' };
  assert.deepEqual(problemsAmong([late]), [
    { id: 'overdue:AC-1', rule: 'overdue', msg: 'overdue', key: 'AC-1', project: 'site', args },
  ]);
});

test('a milestone past its day is overdue; work due today, done, endless, with no day, and a sub-task are not', () => {
  const past = { start: null, due: '2026-12-02' };
  const tasks = [
    makeLaunch(past),
    makeWork({ start: null, due: '2026-12-03' }),
    makeWork({ ...past, cat: 'done' }),
    makeLaunch({ ...past, loe: true }),
    makeWork({ start: null, due: null }),
    makeWork({ ...past, type: 'subtask' }),
  ];
  assert.deepEqual(countsOf(tasks), [1, 0, 0, 0, 0, 0]);
});

test('AC3: work on its assignee’s day off is dayOff, on several of them dayOffMany with the first and how many', () => {
  const told = { rule: 'dayOff', key: 'AC-1', project: 'site' };
  const away = [
    makeTimeOff({ from: '2026-12-10', to: '2026-12-14' }),
    makeTimeOff({ from: '2026-12-07', to: '2026-12-07' }),
  ];
  assert.deepEqual(
    [
      problemsAmong([makeWork()], { plan: { timeOff: [makeTimeOff()] } }),
      problemsAmong([makeWork()], { plan: { timeOff: away } }),
    ],
    [
      [{ id: 'dayOff:AC-1', msg: 'dayOff', args: { person: 'dana', date: '2026-12-09', n: 1 }, ...told }],
      [
        {
          id: 'dayOff:AC-1:dayOffMany',
          msg: 'dayOffMany',
          args: { person: 'dana', date: '2026-12-07', n: 3 },
          ...told,
        },
      ],
    ],
  );
});

test('days off at both ends of the work count; those outside it, at a weekend, of a few hours or of another do not', () => {
  const work = makeWork({ start: '2026-12-04', due: '2026-12-08' });
  const off = (from: string, over = {}): number =>
    problemsAmong([work], { plan: { timeOff: [makeTimeOff({ from, to: from, ...over })] } }).length;
  assert.deepEqual(
    [off('2026-12-04'), off('2026-12-08'), off('2026-12-03'), off('2026-12-09'), off('2026-12-05')],
    [1, 1, 0, 0, 0],
  );
  assert.deepEqual([off('2026-12-07', { hours: 3 }), off('2026-12-07', { person: 'omar' })], [0, 0]);
});

test('#423 AC1 AC6: days asked for, declined or withdrawn are no day off of the work on them', () => {
  const told = (state: TimeOffState): number =>
    problemsAmong([makeWork()], { plan: { timeOff: [makeTimeOff({ state })] } }).length;
  assert.deepEqual(TIME_OFF_STATES.map(told), [0, 1, 0, 0]);
});

test('a milestone, done work, and work with no start, no due day or nobody on it have no day off', () => {
  const tasks = [
    makeWork({ type: 'epic' }),
    makeWork({ cat: 'done' }),
    makeWork({ start: null }),
    makeWork({ due: null }),
    makeWork({ assignee: null, status: 'To Do', cat: 'todo' }),
  ];
  const plan = { timeOff: [makeTimeOff()] };
  assert.deepEqual(
    tasks.map((task) => problemsAmong([task], { plan })),
    [[], [], [], [], []],
  );
});

test('a day off is told at the sub-task of the same person that carries the days, else at the task', () => {
  const plan = { timeOff: [makeTimeOff()] };
  const under = (over: Partial<GanttItem>): number =>
    problemsAmong([makeWork(), makeWork({ key: 'AC-2', type: 'subtask', parent: 'AC-1', ...over })], { plan }).length;
  assert.deepEqual(
    [under({}), under({ assignee: 'omar' }), under({ start: null }), under({ due: null }), under({ cat: 'done' })],
    [0, 1, 1, 1, 1],
  );
});

test('the day off of a person switched off in Settings is no problem', () => {
  const load = makeLoadRules({ hiddenPeople: ['dana'] });
  assert.deepEqual(problemsAmong([makeWork()], { plan: { timeOff: [makeTimeOff()] }, settings: { load } }), []);
});

/** Work Dana holds that has been blocked since this day. */
function makeBlocked(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ status: 'Blocked', blockedSince: '2026-11-27', ...over });
}

test('AC3: work blocked for more working days than allowed is blockedLong, told with the day it began and its note', () => {
  assert.deepEqual(
    [problemsAmong([makeBlocked()]), problemsAmong([makeBlocked({ blockedNote: 'Waiting for the texts' })])],
    [
      [makeProblem('blockedLong', { args: { n: 4, limit: 3, since: '2026-11-27', note: null } })],
      [makeProblem('blockedLong', { args: { n: 4, limit: 3, since: '2026-11-27', note: 'Waiting for the texts' } })],
    ],
  );
});

test('work blocked for as long as allowed, a sub-task, work unblocked, and work blocked since nobody knows are none', () => {
  const tasks = [
    makeBlocked({ blockedSince: '2026-11-30' }),
    makeBlocked({ type: 'subtask' }),
    makeBlocked({ status: 'In Progress' }),
    makeWork({ status: 'Blocked' }),
  ];
  assert.deepEqual(countsOf(tasks), [0, 0, 0, 0]);
  assert.deepEqual(problemsAmong([makeBlocked()], { settings: { blockedLimit: 4 } }), []);
});

test('#444 AC2: a milestone said to live without a date is not asked for one; any other word of it changes nothing', () => {
  const undated = makeLaunch({ due: null });
  const found = [{ noDate: true }, { noDate: false }, { shared: true }].map((said) =>
    dateProblems(undated, [factsOf(makePlan({ items: [undated], marks: { 'AC-9': said } })), makeProblemSettings()]),
  );
  assert.deepEqual(
    found.map((problems) => problems.map(({ rule }) => rule)),
    [[], ['noMilestoneDate'], ['noMilestoneDate']],
  );
});
