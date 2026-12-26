// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems a milestone's day makes on Thursday 3 Dec 2026: open work nobody is assigned to while it runs or as that
 * day comes near, and work with no due day of its own once it has passed.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dateProblems } from '../src/dateProblems.ts';
import type { GanttItem, GanttPlan } from '../src/plan.ts';
import { factsOf } from '../src/planFacts.ts';
import type { Problem } from '../src/problem.ts';
import { makePlan, makeProblem, makeProblemSettings, makeWork } from './plans.ts';

/** The day in two weeks, the last one near by default. */
const IN_TWO_WEEKS = '2026-12-17';

/** Milestone «Launch», due in two weeks. */
function makeLaunch(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', due: IN_TWO_WEEKS, assignee: null, ...over });
}

/** Work of the milestone not begun, with no dates of its own and nobody assigned. */
function makeUnassigned(over: Partial<GanttItem> = {}): GanttItem {
  const unset = { start: null, due: null, assignee: null } as const;
  return makeWork({ epic: 'AC-9', status: 'To Do', cat: 'todo', ...unset, ...over });
}

/** The problems of this task under this milestone, a milestone being near this many days ahead. */
function problemsUnder(
  task: GanttItem,
  milestone: GanttItem,
  { soonDays = 14, ...plan }: Partial<GanttPlan> & { soonDays?: number } = {},
): Problem[] {
  const facts = factsOf(makePlan({ items: [task, milestone], ...plan }));
  return dateProblems(task, [facts, makeProblemSettings({ soonDays })]);
}

/** The problem of work nobody is assigned to, said with this sentence. */
function makeNobody(msg: string, args: Problem['args']): Problem {
  return makeProblem('noAssignee', { msg, args });
}

test('work in progress that nobody is assigned to is noAssignee, under a milestone or none, whatever its day', () => {
  const running = makeUnassigned({ status: 'In Progress', cat: 'progress' });
  const told = [makeNobody('noOneRunning', { why: 'running' })];
  const far = makeLaunch({ due: '2027-03-01' });
  assert.deepEqual(
    [problemsUnder(running, makeLaunch()), problemsUnder(running, far), problemsUnder({ ...running, epic: null }, far)],
    [told, told, told],
  );
});

test('work not begun that nobody is assigned to is noAssignee as its milestone nears, on its day and past it', () => {
  const near = ['2026-12-04', '2026-12-03', '2026-12-02'].map((due) =>
    problemsUnder(makeUnassigned({ due: '2026-12-03' }), makeLaunch({ due })).filter(
      ({ rule }) => rule === 'noAssignee',
    ),
  );
  assert.deepEqual(near, [
    [makeNobody('noOneNear', { why: 'near', n: 1, msDue: '2026-12-04' })],
    [makeNobody('noOneToday', { why: 'near', n: 0, msDue: '2026-12-03' })],
    [makeNobody('noOnePast', { why: 'near', n: -1, msDue: '2026-12-02' })],
  ]);
});

test('a milestone is near from as many calendar days ahead as Settings says, that day itself among them', () => {
  const [last, after] = [makeLaunch(), makeLaunch({ due: '2026-12-18' })];
  const task = makeUnassigned();
  const told = makeNobody('noOneNear', { why: 'near', n: 14, msDue: IN_TWO_WEEKS });
  assert.deepEqual(
    [
      problemsUnder(task, last),
      problemsUnder(task, after),
      problemsUnder(task, last, { soonDays: 13 }),
      problemsUnder(task, after, { soonDays: 15 }).length,
    ],
    [[told], [], [], 1],
  );
});

test('a milestone with no due day, without end, canceled or done is never near, nor is none at all', () => {
  const none = [{ due: null }, { loe: true }, { status: 'Canceled' }, { cat: 'done' }] as const;
  const milestones = none.map((over) => makeLaunch(over));
  const counts = milestones.map((milestone) => problemsUnder(makeUnassigned(), milestone).length);
  assert.deepEqual([counts, problemsUnder(makeUnassigned({ epic: null }), makeLaunch())], [[0, 0, 0, 0], []]);
});

test('a sub-task nobody is assigned to is told too, by the milestone of its parent when it names none', () => {
  const subtask = makeUnassigned({ type: 'subtask', epic: null, parent: 'AC-2' });
  const [parent, milestone] = [makeWork({ key: 'AC-2', epic: 'AC-9' }), makeLaunch()];
  const told = problemsUnder(subtask, milestone, { items: [subtask, parent, milestone] });
  assert.deepEqual(told, [makeNobody('noOneNear', { why: 'near', n: 14, msDue: IN_TWO_WEEKS })]);
});

test('a milestone, ongoing work, work done and work somebody is assigned to are not noAssignee', () => {
  const running = { status: 'In Progress', cat: 'progress' } as const;
  const tasks = [
    makeUnassigned({ type: 'epic', due: '2026-12-10', ...running }),
    makeUnassigned({ loe: true, ...running }),
    makeUnassigned({ cat: 'done', status: 'Done' }),
    makeUnassigned({ assignee: 'omar', ...running }),
    makeUnassigned({ assignee: 'omar' }),
  ];
  assert.deepEqual(
    tasks.map((task) => problemsUnder(task, makeLaunch())),
    [[], [], [], [], []],
  );
});

test('#444 AC3: work said to be the team’s is asked for nobody, nor is a sub-task right under it', () => {
  const running = makeUnassigned({ status: 'In Progress', cat: 'progress', parent: 'AC-2' });
  const marked = ['AC-1', 'AC-2', 'AC-3'].map(
    (key) => problemsUnder(running, makeLaunch(), { marks: { [key]: { shared: true } } }).length,
  );
  assert.deepEqual(marked, [0, 0, 1]);
});

test('work with no due day is overdue once its milestone’s day has passed, told with that day and its status', () => {
  const task = makeUnassigned({ assignee: 'dana' });
  const args = { msDue: '2026-12-02', status: 'To Do' };
  assert.deepEqual(
    [problemsUnder(task, makeLaunch({ due: '2026-12-02' })), problemsUnder(task, makeLaunch({ due: '2026-12-03' }))],
    [[makeProblem('overdue', { id: 'overdue:AC-1:overdueByMs', msg: 'overdueByMs', args })], []],
  );
});

test('work past its own due day is overdue by it, though its milestone’s day has passed too', () => {
  const task = makeUnassigned({ assignee: 'dana', due: '2026-12-01' });
  const args = { due: '2026-12-01', status: 'To Do' };
  assert.deepEqual(problemsUnder(task, makeLaunch({ due: '2026-12-02' })), [makeProblem('overdue', { args })]);
});
