// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Earned value in hours on Thursday 3 Dec 2026, of a milestone and of every other scope, worked out by hand.
 *
 * @remarks
 * The work's usual days here are the ten working days from Monday 30 Nov to Friday 11 Dec: four have passed.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { earnedValueOf, type EarnedValue } from '../src/earnedValue.ts';
import type { ValueScope } from '../src/earnedWork.ts';
import type { GanttItem, GanttPlan } from '../src/plan.ts';
import { makeBuilding, makePlan, makeWork, makeWorklog } from './plans.ts';

/** The value of the milestone over these tasks. */
function valueOf(items: GanttItem[], over: Partial<GanttPlan> = {}, ongoing: string[] = []): EarnedValue | null {
  return earnedValueOf(makePlan({ items, ...over }), new Set(ongoing))({ milestone: 'AC-9' });
}

/** The hours planned and earned of this one task, on the plan's day. */
function hoursOf(item: GanttItem, over: Partial<GanttPlan> = {}): unknown[] {
  const value = valueOf([item], over);
  return [value?.planned, value?.earned];
}

test('work under way is planned by the days passed and earned at a fifth', () => {
  assert.deepEqual(valueOf([makeBuilding()]), { planned: 16, earned: 8, actual: 0, spi: 0.5, cpi: null });
});

test('work of a project without end stays out of the schedule’s index alone; of nothing else there is none', () => {
  const items = [makeBuilding(), makeBuilding({ key: 'AC-2', project: 'app', cat: 'done', closed: '2026-12-01' })];
  const worklogs = [makeWorklog({ hours: 48 })];
  const value = { planned: 32, earned: 48, actual: 48, cpi: 1 };
  assert.deepEqual(
    [[], ['app'], ['site', 'app']].map((ongoing) => valueOf(items, { worklogs }, ongoing)),
    [
      { ...value, spi: 1.5 },
      { ...value, spi: 0.5 },
      { ...value, spi: null },
    ],
  );
});

test('work is planned in full from its last day, and not before its first or with no days at all', () => {
  const planned = [
    makeBuilding({ due: '2026-12-03' }),
    makeBuilding({ start: '2026-11-02', due: '2026-12-02' }),
    makeBuilding({ start: null }),
    makeBuilding({ start: '2026-12-04' }),
    makeBuilding({ start: '2026-12-03', due: '2026-12-04' }),
  ].map((item) => hoursOf(item)[0]);
  assert.deepEqual(planned, [40, 40, 0, 0, 20]);
});

test('work over a weekend alone is planned at its end', () => {
  const weekend = makeBuilding({ start: '2026-12-05', due: '2026-12-06' });
  const planned = ['2026-12-05', '2026-12-06'].map((today) => hoursOf(weekend, { today })[0]);
  assert.deepEqual(planned, [0, 40]);
});

test('work with no days of its own is planned on its milestone’s', () => {
  const milestone = makeWork({ key: 'AC-9', type: 'epic', start: '2026-11-30', due: '2026-12-11' });
  assert.equal(valueOf([milestone, makeBuilding({ start: null })])?.planned, 16);
});

test('done work is earned in full from the day it closed, else from its last day, else today', () => {
  const done = { cat: 'done', status: 'Done' } as const;
  const earned = [
    makeBuilding({ ...done, closed: '2026-12-03' }),
    makeBuilding({ ...done, closed: '2026-12-04' }),
    makeBuilding(done),
    makeBuilding({ ...done, due: '2026-12-02' }),
    makeBuilding({ ...done, start: null }),
    makeBuilding({ closed: '2026-12-01' }),
  ].map((item) => hoursOf(item)[1]);
  assert.deepEqual(earned, [40, 8, 8, 40, 40, 8]);
});

test('work has begun by its first hour logged, else by its status, and blocked only where it was begun before', () => {
  const todo = makeBuilding({ cat: 'todo', status: 'To Do' });
  const began = '2026-12-02';
  const logged = (...dates: string[]): Partial<GanttPlan> => ({ worklogs: dates.map((date) => makeWorklog({ date })) });
  const earned = [
    hoursOf(todo),
    hoursOf({ ...todo, began }),
    hoursOf(makeBuilding({ status: 'Blocked' })),
    hoursOf(makeBuilding({ status: 'Blocked', began })),
    hoursOf({ ...todo, status: 'Blocked', began }),
    hoursOf(makeBuilding({ status: 'Blocked' }), logged('2026-12-03')),
    hoursOf(todo, logged('2026-12-04', '2026-12-03')),
    hoursOf(makeBuilding(), logged('2026-12-04')),
    hoursOf(todo, { worklogs: [makeWorklog({ key: 'AC-2' })] }),
  ].map(([, hours]) => hours);
  assert.deepEqual(earned, [0, 0, 0, 8, 8, 8, 8, 0, 0]);
});

test('an hour logged on one task begins that task alone, not another of the milestone', () => {
  const todo = makeBuilding({ cat: 'todo', status: 'To Do' });
  const worklogs = [makeWorklog({ key: 'AC-2' })];
  assert.equal(valueOf([todo, { ...todo, key: 'AC-2' }], { worklogs })?.earned, 8);
});

test('the hours spent are all those logged by the day on the milestone’s tasks, and what they earned is by the hour', () => {
  const unestimated = makeBuilding({ key: 'AC-2', estimate: null });
  const worklogs = [
    makeWorklog({ hours: 7 }),
    makeWorklog({ key: 'AC-2', hours: 5, date: '2026-12-03' }),
    makeWorklog({ hours: 9, date: '2026-12-04' }),
    makeWorklog({ key: 'AC-3', hours: 9 }),
  ];
  assert.deepEqual(valueOf([makeBuilding(), unestimated], { worklogs }), {
    ...{ planned: 16, earned: 8, actual: 12 },
    ...{ spi: 0.5, cpi: 0.67 },
  });
});

test('an estimate counts once: a task’s own goes when one under it has its own', () => {
  const below = makeBuilding({ key: 'AC-2', type: 'subtask', parent: 'AC-1', estimate: 10 });
  assert.equal(valueOf([makeBuilding(), below])?.planned, 4);
});

test('an invoice, canceled work and another milestone’s work are no part of the value', () => {
  const others = [{ invoice: true }, { status: 'Canceled' }, { epic: 'AC-8' }] satisfies Partial<GanttItem>[];
  const items = others.map((over, place) => makeBuilding({ key: `AC-${String(place + 2)}`, ...over }));
  const worklogs = items.map(({ key }) => makeWorklog({ key }));
  assert.deepEqual(valueOf([makeBuilding(), ...items], { worklogs }), {
    ...{ planned: 16, earned: 8, actual: 0 },
    ...{ spi: 0.5, cpi: null },
  });
});

test('an index is told from half an hour of its base', () => {
  const over = { start: '2026-12-01', due: '2026-12-02', cat: 'todo', status: 'To Do' } as const;
  const indexes = [0.5, 0.4].map((estimate) => valueOf([makeBuilding({ ...over, estimate })])?.spi);
  assert.deepEqual(indexes, [0, null]);
});

test('work nobody gave a day is behind no plan: beside other work the schedule’s index is that work’s alone', () => {
  const nowhere = makeBuilding({ key: 'AC-2', start: null });
  assert.deepEqual(
    [valueOf([nowhere]), valueOf([makeBuilding(), nowhere])],
    [
      { planned: 0, earned: 8, actual: 0, spi: null, cpi: null },
      { planned: 16, earned: 16, actual: 0, spi: 0.5, cpi: null },
    ],
  );
});

test('a milestone with nothing estimated under it has no value', () => {
  assert.deepEqual(
    [valueOf([]), valueOf([makeBuilding({ estimate: null }), makeBuilding({ estimate: 0 })])],
    [null, null],
  );
});

test('AC1: the value is asked of the company, of projects, of a milestone, or of a task with those right under it', () => {
  const launch = makeBuilding({ key: 'AC-9', type: 'epic', epic: null, estimate: 100 });
  const items = [
    launch,
    makeBuilding({ estimate: null }),
    makeBuilding({ key: 'AC-2', type: 'subtask', parent: 'AC-1', estimate: 10 }),
    makeBuilding({ key: 'AC-3', epic: null, estimate: 20 }),
    makeBuilding({ key: 'AC-4', project: 'app', estimate: 40 }),
    makeBuilding({ key: 'AC-5', project: null, epic: null, estimate: 80 }),
  ];
  const scopes: ValueScope[] = [
    ...[{ all: true } as const, { projects: ['site'] }, { projects: ['site', 'app'] }, { milestone: 'AC-9' }],
    ...[{ task: 'AC-1' }, { task: 'AC-3' }, { task: 'AC-7' }],
  ];
  const valueIn = earnedValueOf(makePlan({ items }), new Set());
  assert.deepEqual(
    scopes.map((scope) => valueIn(scope)?.planned),
    [60, 12, 28, 20, 4, 8, undefined],
  );
});

test('a plan that brings no hours logged has none spent', () => {
  const plan = { today: '2026-12-03', items: [makeBuilding()] };
  assert.equal(earnedValueOf(plan, new Set())({ all: true })?.actual, 0);
});
