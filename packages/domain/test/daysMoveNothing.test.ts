// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The days of the work are facts beside the plan: no figure Vikha works out of a plan moves with the day it began, and
 * with the day it closed only the day its payment is expected and the past weeks of the earned value.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { criticalPathOf } from '../src/criticalPath.ts';
import { earnedFiguresOf } from '../src/earnedFigures.ts';
import { loadOf } from '../src/load.ts';
import { overdueSince } from '../src/overdue.ts';
import { expectedDue } from '../src/paymentDue.ts';
import type { GanttItem, GanttPlan } from '../src/plan.ts';
import { problemsOf } from '../src/problems.ts';
import { makeLinks } from './links.ts';
import {
  makeBuilding,
  makeLoadRules,
  makePayment,
  makePerson,
  makePlan,
  makeProblemSettings,
  makeWork,
  makeWorklog,
} from './plans.ts';

/** A milestone with work under way, a task finished late, one blocked and overdue, and one to come, all begun this day; none said, the blocked one alone. */
function makeLaunchPlan(began: GanttItem['began']): GanttPlan {
  const items = [
    makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', start: '2026-11-23', due: '2026-12-11' }),
    makeBuilding(),
    makeBuilding({ key: 'AC-2', status: 'Done', cat: 'done', closed: '2026-12-02' }),
    makeBuilding({
      key: 'AC-3',
      status: 'Blocked',
      due: '2026-12-01',
      blockedSince: '2026-11-24',
      began: '2026-11-23',
    }),
    makeBuilding({ key: 'AC-4', status: 'To Do', cat: 'todo', start: '2026-12-10' }),
  ];
  const [people, worklogs] = [[makePerson()], [makeWorklog({ hours: 10 })]];
  const links = makeLinks(['AC-1', 'startAfterEnd', 'AC-2']);
  return makePlan({ people, worklogs, links, items: items.map((item) => ({ ...item, began: began ?? item.began })) });
}

/** Every figure of the plan: what is late, the path, the earned value, the load of two weeks and the problems. */
function figuresOf(plan: GanttPlan): unknown[] {
  const find = (key: string | null): GanttItem | undefined => plan.items.find((item) => item.key === key);
  const late = plan.items.map((item) => overdueSince(item, plan.today, find));
  const load = ['2026-11-30', '2026-12-07'].map(loadOf(plan, makeLoadRules())(makePerson()));
  const earned = earnedFiguresOf(plan, new Set())({ milestone: 'AC-9' });
  return [late, [...criticalPathOf(plan, 'AC-9')], earned, load, problemsOf(plan, makeProblemSettings())];
}

test('AC5: lateness, the critical path, load, earned value and the problems are the same whatever day work began', () => {
  const counted = figuresOf(makeLaunchPlan(null));
  assert.partialDeepStrictEqual(counted.slice(0, 3), [
    [null, null, null, '2026-12-01', null],
    ['AC-1', 'AC-2'],
    { budget: 160, actual: 10 },
  ]);
  const days = ['2026-10-05', '2026-12-03'];
  assert.deepEqual(
    days.map((day) => figuresOf(makeLaunchPlan(day))),
    [counted, counted],
  );
});

/** A milestone finished on this day with the one task under it, both planned from 2 Nov to 11 Dec 2026. */
function makeFinishedPlan(closed: GanttItem['closed']): GanttPlan {
  const done = { status: 'Done', cat: 'done', closed, start: '2026-11-02', due: '2026-12-11' } as const;
  const items = [makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', ...done }), makeBuilding(done)];
  return makePlan({ people: [makePerson()], worklogs: [makeWorklog({ date: '2026-11-03', hours: 10 })], items });
}

/** What moves with the closing: the day the milestone's payment is expected, and what was earned by each week's end. */
function movedBy(plan: GanttPlan): unknown[] {
  const { curve } = earnedFiguresOf(plan, new Set())({ milestone: 'AC-9' }) ?? { curve: [] };
  return [expectedDue(plan.items, makePayment()).day, curve.map(({ earned }) => earned)];
}

/** What stays whatever the closing was: every figure of the plan, of the earned value what it is today. */
function stayingOf(plan: GanttPlan): unknown[] {
  const [late, path, earned, ...others] = figuresOf(plan);
  return [late, path, { ...Object(earned), curve: [] }, ...others];
}

test('AC5: a closing day said earlier moves the payment expected from it and the past weeks earned, and nothing else', () => {
  const [counted, said] = [makeFinishedPlan('2026-12-02'), makeFinishedPlan('2026-11-06')];
  assert.deepEqual(
    [movedBy(counted), movedBy(said)],
    [
      ['2026-12-12', [8, 8, 8, 8, 40, null, null]],
      ['2026-11-16', [40, 40, 40, 40, 40, null, null]],
    ],
  );
  assert.deepEqual(stayingOf(said), stayingOf(counted));
});
