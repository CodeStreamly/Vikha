// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Everything earned value tells of a scope on Thursday 3 Dec 2026, worked out by hand.
 *
 * @remarks
 * The usual work (`makeBuilding`) is 40 hours over the ten working days from Monday 30 Nov, day number 20787, to Friday
 * 11 Dec: four have passed, so 16 hours are planned, and 8 earned once it is under way.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { earnedFiguresOf, type EarnedFigures } from '../src/earnedFigures.ts';
import type { ValueScope } from '../src/earnedWork.ts';
import type { GanttItem, GanttPlan } from '../src/plan.ts';
import { makeBuilding, makePlan, makeWork, makeWorklog } from './plans.ts';

/** The Mondays 23 and 30 Nov, 7 and 14 Dec 2026, as day numbers. */
const [NOV_23, NOV_30, DEC_7, DEC_14] = [20780, 20787, 20794, 20801];

/** The milestone the usual work is of. */
const LAUNCH = { milestone: 'AC-9' };

/** The milestone, due with the usual work. */
function makeLaunch(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', start: '2026-11-30', due: '2026-12-11', ...over });
}

/** The figures of a scope over these tasks. */
function figuresOf(items: GanttItem[], over: Partial<GanttPlan> = {}, scope: ValueScope = LAUNCH): EarnedFigures {
  const figures = earnedFiguresOf(makePlan({ items, ...over }), new Set(['app']))(scope);
  assert.ok(figures);
  return figures;
}

/** The curve of the milestone over these tasks, each week as its Monday and what was planned, earned and spent. */
function curveOf(items: GanttItem[], over: Partial<GanttPlan> = {}): unknown[] {
  return figuresOf(items, over).curve.map(({ monday, planned, earned, actual }) => [monday, planned, earned, actual]);
}

test('AC1: work behind its plan and over its hours tells its budget, how far off it is, its forecast and its curve', () => {
  assert.deepEqual(figuresOf([makeLaunch(), makeBuilding()], { worklogs: [makeWorklog({ hours: 10 })] }), {
    ...{ planned: 16, earned: 8, actual: 10, spi: 0.5, cpi: 0.8, isOngoing: false, budget: 40 },
    ...{ ahead: -8, saved: -2, forecast: 50, toSpend: 40, spare: -10, donePercent: 20 },
    curve: [
      { monday: NOV_30, planned: 16, earned: 8, actual: 10, spi: 0.5, cpi: 0.8 },
      { monday: DEC_7, planned: 40, earned: null, actual: null, spi: null, cpi: null },
      { monday: DEC_14, planned: 40, earned: null, actual: null, spi: null, cpi: null },
    ],
    milestones: [{ key: 'AC-9', title: 'Launch', due: 20798, isLate: false }],
  });
});

test('AC1: figures are told to a tenth of an hour and a whole per cent, the forecast by the whole budget', () => {
  const thirds = [
    makeBuilding({ estimate: 11.54 }),
    makeBuilding({ key: 'AC-2', estimate: 11.54, cat: 'todo', status: 'To Do' }),
  ];
  const { budget, donePercent, ...figures } = figuresOf([...thirds, makeBuilding({ key: 'AC-3', estimate: 11.54 })], {
    worklogs: [makeWorklog({ hours: 3.35 })],
  });
  const { planned, earned, actual, ahead, saved, forecast, toSpend, spare } = figures;
  assert.deepEqual([planned, earned, actual, budget, donePercent], [13.8, 4.6, 3.4, 34.6, 13]);
  assert.deepEqual([ahead, saved, forecast, toSpend, spare], [-9.2, 1.2, 25.6, 22.2, 9]);
});

test('AC1: with nothing spent, or nothing earned for what was, there is no pace to forecast by', () => {
  const none = { forecast: null, toSpend: null, spare: null };
  const idle = [makeBuilding({ cat: 'todo', status: 'To Do' }), makeBuilding({ key: 'AC-2', estimate: null })];
  const unearned = figuresOf(idle, { worklogs: [makeWorklog({ key: 'AC-2', hours: 4 })] });
  const told = [figuresOf([makeBuilding()]), unearned].map(({ cpi, forecast, toSpend, spare }) => {
    return [cpi, { forecast, toSpend, spare }];
  });
  assert.deepEqual(told, [
    [null, none],
    [0, none],
  ]);
});

test('AC1: work done over its hours has nothing left to spend, though its rounded pace forecasts less than it took', () => {
  const done = makeBuilding({ cat: 'done', status: 'Done', closed: '2026-12-02' });
  const { cpi, forecast, toSpend, spare } = figuresOf([done], { worklogs: [makeWorklog({ hours: 60 })] });
  assert.deepEqual([cpi, forecast, toSpend, spare], [0.67, 59.7, 0, -19.7]);
});

test('AC1: the curve begins with the first planned day or the first hour, whichever is earlier, and earns from it', () => {
  const early = makeBuilding({ start: '2026-11-24', due: '2026-12-04', estimate: 9 });
  const later = makeBuilding({ start: '2026-12-07' });
  const noted = makeBuilding({ key: 'AC-2', estimate: null });
  assert.deepEqual(
    [curveOf([early]), curveOf([later, noted], { worklogs: [makeWorklog({ key: 'AC-2', date: '2026-11-29' })] })],
    [
      [
        [NOV_23, 4, 1.8, 0],
        [NOV_30, 8, 1.8, 0],
        [DEC_7, 9, null, null],
      ],
      [
        [NOV_23, 0, 0, 2],
        [NOV_30, 0, 8, 2],
        [DEC_7, 40, null, null],
        [DEC_14, 40, null, null],
      ],
    ],
  );
});

test('AC1: this week’s point is as of today, and a week that begins today has one', () => {
  const worklogs = [makeWorklog(), makeWorklog({ date: '2026-12-04', hours: 5 })];
  const closing = makeBuilding({ cat: 'done', status: 'Done', closed: '2026-12-04' });
  assert.deepEqual(
    [curveOf([closing], { worklogs })[0], curveOf([makeBuilding()], { today: '2026-12-07' })[1]],
    [
      [NOV_30, 16, 8, 2],
      [DEC_7, 24, 8, 0],
    ],
  );
});

test('AC1: the curve runs six days past the last planned day, and past today when the work has ended before it', () => {
  const mondays = [{ due: '2026-12-07' }, { due: '2026-12-08' }, { start: '2026-11-23', due: '2026-11-27' }].map(
    (days) => figuresOf([makeBuilding(days)]).curve.map(({ monday }) => monday),
  );
  assert.deepEqual(mondays, [
    [NOV_30, DEC_7],
    [NOV_30, DEC_7, DEC_14],
    [NOV_23, NOV_30, DEC_7],
  ]);
});

test('AC1: work that stands nowhere has no curve until an hour is logged on it', () => {
  const nowhere = makeBuilding({ start: null });
  assert.deepEqual(
    [curveOf([nowhere]), curveOf([nowhere], { worklogs: [makeWorklog({ date: '2026-11-24' })] })],
    [
      [],
      [
        [NOV_23, 0, 8, 2],
        [NOV_30, 0, 8, 2],
        [DEC_7, 0, null, null],
      ],
    ],
  );
});

/** The indexes of each week of the curve over these tasks. */
function indexesOf(items: GanttItem[], over: Partial<GanttPlan> = {}): unknown[] {
  return figuresOf(items, over).curve.map(({ spi, cpi }) => [spi, cpi]);
}

test('#635: a week over tells the indexes it ended with, the week not over those of the plan’s day', () => {
  const early = makeBuilding({ start: '2026-11-23', due: '2026-12-04' });
  const worklogs = [makeWorklog({ date: '2026-11-24', hours: 4 }), makeWorklog({ date: '2026-12-01', hours: 6 })];
  assert.deepEqual(indexesOf([early], { worklogs }), [
    [0.4, 2],
    [0.22, 0.8],
    [null, null],
  ]);
});

test('#635: the weeks of work without end tell no index of the schedule, beside other work only that work’s', () => {
  const endless = makeBuilding({ key: 'AC-2', project: 'app', cat: 'done', closed: '2026-12-01' });
  assert.deepEqual(
    [indexesOf([endless])[0], indexesOf([makeBuilding(), endless])[0]],
    [
      [null, null],
      [0.5, null],
    ],
  );
});

test('AC2: work of a project without end, or with no day, is no part of the schedule; a scope of nothing else has none', () => {
  const endless = makeBuilding({ key: 'AC-2', project: 'app', cat: 'done', closed: '2026-12-01' });
  const told = [[makeBuilding(), endless], [endless], [makeBuilding({ start: null })]].map((items) => {
    const { isOngoing, spi, ahead, planned, earned } = figuresOf(items);
    return [isOngoing, spi, ahead, planned, earned];
  });
  assert.deepEqual(told, [
    [false, 0.5, -8, 32, 48],
    [true, null, null, 16, 40],
    [true, null, null, 0, 8],
  ]);
});

/** Milestones of the site and the app, on both sides of the plan's day, and those with nothing to mark. */
function makeMilestones(): GanttItem[] {
  return [
    makeLaunch(),
    makeLaunch({ key: 'AC-10', due: '2026-12-02' }),
    makeLaunch({ key: 'AC-11', due: '2026-12-01', cat: 'done' }),
    makeLaunch({ key: 'AC-12', due: '2026-12-03', project: 'app' }),
    makeLaunch({ key: 'AC-13', loe: true }),
    makeLaunch({ key: 'AC-14', due: null }),
    makeLaunch({ key: 'AC-15', status: 'Canceled' }),
    makeBuilding(),
  ];
}

test('AC1: the milestones of the scope come by their due day, late once it has passed and they are not done', () => {
  const scopes = [
    { projects: ['site'] },
    { projects: ['site', 'app'] },
    LAUNCH,
    { all: true },
    { task: 'AC-1' },
  ] as const;
  const told = scopes.map((scope) =>
    figuresOf(makeMilestones(), {}, scope).milestones.map(({ key, isLate }) => (isLate ? `${key} late` : key)),
  );
  assert.deepEqual(told, [['AC-11', 'AC-10 late', 'AC-9'], ['AC-11', 'AC-10 late', 'AC-12', 'AC-9'], ['AC-9'], [], []]);
});

test('a scope with nothing estimated has no figures', () => {
  const figures = earnedFiguresOf(makePlan({ items: [makeLaunch(), makeBuilding({ estimate: null })] }), new Set());
  assert.equal(figures(LAUNCH), null);
});
