// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of a task that waits for others, on Thursday 3 Dec 2026: it starts before one of them has ended, and it
 * has been blocked too long.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dateProblems } from '../src/dateProblems.ts';
import { LINK_KINDS } from '../src/linkKinds.ts';
import type { TaskLink } from '../src/links.ts';
import type { GanttItem } from '../src/plan.ts';
import { factsOf } from '../src/planFacts.ts';
import type { Problem } from '../src/problem.ts';
import { makeLink, makeLinks } from './links.ts';
import { makePlan, makeProblem, makeProblemSettings, makeWork } from './plans.ts';

/** The problems of the first of these tasks, on a plan of them all, linked so. */
function problemsAmong(items: readonly [GanttItem, ...GanttItem[]], ...links: TaskLink[]): Problem[] {
  return dateProblems(items[0], [factsOf(makePlan({ items: [...items], links })), makeProblemSettings()]);
}

/** The problems of the first task when it begins after the end of this one. */
function problemsAfter(other: Partial<GanttItem>, task: Partial<GanttItem> = {}): Problem[] {
  return problemsAmong([makeWork(task), makeWork({ key: 'AC-2', ...other })], makeLink());
}

test('AC3: a task that starts before each open one it waits for has ended is beforeBlocker, a problem of its own for each', () => {
  const items = [
    makeWork(),
    makeWork({ key: 'AC-2', due: '2026-12-07' }),
    makeWork({ key: 'AC-3', due: '2026-12-09' }),
  ] as const;
  const links = makeLinks(
    ['AC-4', 'startAfterEnd', 'AC-3'],
    ['AC-1', 'startAfterEnd', 'AC-3'],
    ['AC-1', 'startAfterEnd', 'AC-2'],
  );
  const late = (blocker: string, blockerDue: string): Problem =>
    makeProblem('beforeBlocker', {
      ...{ id: `beforeBlocker:AC-1:${blocker}`, args: { start: '2026-12-07', blocker, blockerDue } },
    });
  assert.deepEqual(problemsAmong([...items], ...links), [late('AC-2', '2026-12-07'), late('AC-3', '2026-12-09')]);
});

test('only a link that holds a start until an end is read by the days of the plan', () => {
  const tasks = [makeWork(), makeWork({ key: 'AC-2' })] as const;
  const counts = LINK_KINDS.map(({ id: kind }) => problemsAmong([...tasks], makeLink({ kind })).length);
  assert.deepEqual(counts, [1, 0, 0, 0, 0, 0, 0, 0]);
});

test('a task that ended before the start, with no due day, done or canceled is waited for by nobody', () => {
  const over = [
    { due: '2026-12-06' },
    { due: null },
    { cat: 'done', status: 'Done' },
    { status: 'Canceled' },
  ] satisfies Partial<GanttItem>[];
  assert.deepEqual(
    over.map((other) => problemsAfter(other)),
    [[], [], [], []],
  );
});

test('a sub-task, a task with no start and one that is done are never before what they wait for', () => {
  const tasks = [{ type: 'subtask' }, { start: null }, { cat: 'done', status: 'Done' }] satisfies Partial<GanttItem>[];
  assert.deepEqual(
    tasks.map((task) => problemsAfter({}, task)),
    [[], [], []],
  );
});

/** The problems of a task blocked since 27 Nov, linked so to one that is over or not. */
function problemsBlocked(task: Partial<GanttItem>, link: Partial<TaskLink>, other: Partial<GanttItem> = {}): Problem[] {
  const blocked = makeWork({ status: 'Blocked', start: null, blockedSince: '2026-11-27', ...task });
  return problemsAmong([blocked, makeWork({ key: 'AC-2', ...other })], makeLink(link));
}

test('a task blocked by an open one it waits for, with no word of its own, is not blocked too long', () => {
  const closed = { id: null, to: null, closed: true, open: true } as const;
  assert.deepEqual(
    [
      problemsBlocked({}, {}),
      problemsBlocked({ blockedNote: null }, { kind: 'startAfterStart' }, { status: 'To Do', cat: 'todo' }),
      problemsBlocked({ blockedNote: '' }, closed),
    ],
    [[], [], []],
  );
});

test('a task blocked for a reason of its own, or by what holds its start no longer, may be blocked too long', () => {
  const told = (note: string | null): Problem[] => [
    makeProblem('blockedLong', { args: { n: 4, limit: 3, since: '2026-11-27', note } }),
  ];
  assert.deepEqual(
    [
      problemsBlocked({ blockedNote: 'Waiting for the texts' }, {}),
      problemsBlocked({}, {}, { status: 'Done', cat: 'done' }),
      problemsBlocked({ blockedNote: '' }, {}, { status: 'Done', cat: 'done' }),
      problemsBlocked({}, { kind: 'endAfterEnd' }),
      problemsBlocked({}, { kind: 'checks' }),
      problemsBlocked({}, { from: 'AC-2', to: 'AC-1' }),
    ],
    [told('Waiting for the texts'), told(null), told(null), told(null), told(null), told(null)],
  );
});
