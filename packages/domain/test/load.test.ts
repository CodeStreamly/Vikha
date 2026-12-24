// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's week against its norm and the weeks they are over capacity, as the design system's
 * `GanttRules.weeklyLoad` and its `overNorm` problem read them: an ended week by the hours logged, this week by the
 * larger of logged and planned, a later week by the plan; under, within or over the norm by the shares Settings gives.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { loadOf, overCapacity, type LoadRules, type WeekLoad } from '../src/load.ts';
import type { GanttPlan, Worklog } from '../src/plan.ts';
import { makeLoadRules, makePerson, makePlan, makeWork, makeWorklog } from './plans.ts';

/** Dana's week from this Monday in this plan, under these rules. */
function weekOf(plan: GanttPlan, monday: string, rules: LoadRules = makeLoadRules()): WeekLoad {
  return loadOf(plan, rules)(makePerson())(monday);
}

test('an ended week reads by the hours logged in it, by the person, Monday to Sunday', () => {
  const worklogs = [
    makeWorklog({ date: '2026-11-23', hours: 3 }),
    makeWorklog({ date: '2026-11-29', hours: 2.25 }),
    makeWorklog({ date: '2026-11-30' }),
    makeWorklog({ date: '2026-11-22' }),
    makeWorklog({ date: '2026-11-24', person: 'omar' }),
  ];
  const plan = makePlan({ worklogs, items: [makeWork({ start: '2026-11-23', due: '2026-11-27' })] });
  const week = weekOf(plan, '2026-11-23');
  assert.deepEqual(week, {
    monday: '2026-11-23',
    time: 'past',
    planned: 10,
    logged: 5.3,
    loggedOn: [{ key: 'AC-1', hours: 5.25 }],
    hours: 5.3,
    norm: 40,
    offDays: 0,
    offHours: 0,
    share: 13,
    tone: 'under',
  });
});

test('this week reads by the larger of logged and planned, a later week by the plan alone', () => {
  const items = [makeWork({ start: '2026-11-30', due: '2026-12-11', estimate: 20 })];
  const logged = (hours: number, date = '2026-12-01'): GanttPlan =>
    makePlan({ items, worklogs: [makeWorklog({ hours, date })] });
  assert.equal(weekOf(logged(4), '2026-11-30').hours, 10);
  assert.equal(weekOf(logged(12), '2026-11-30').hours, 12);
  assert.equal(weekOf(logged(12), '2026-12-07').hours, 10);
  assert.equal(weekOf(logged(12, '2026-12-08'), '2026-12-07').hours, 10);
});

test('a week has ended before this Monday, is the current one on it, and is ahead after it', () => {
  const times = ['2026-11-23', '2026-11-30', '2026-12-07'].map((monday) => weekOf(makePlan(), monday).time);
  assert.deepEqual(times, ['past', 'current', 'ahead']);
});

test('the logged hours are listed task by task, most first, as many in the order first logged on', () => {
  const on = (key: string, hours: number): Worklog => makeWorklog({ key, hours });
  const worklogs = [on('AC-1', 1), on('AC-2', 2), on('AC-3', 2), on('AC-4', 2.5), on('AC-1', 3)];
  assert.deepEqual(weekOf(makePlan({ worklogs }), '2026-11-30').loggedOn, [
    { key: 'AC-1', hours: 4 },
    { key: 'AC-4', hours: 2.5 },
    { key: 'AC-2', hours: 2 },
    { key: 'AC-3', hours: 2 },
  ]);
});

test('a week is under below loadUnder per cent of its norm, over above loadOver, else within it', () => {
  const tones = [27.6, 28, 40, 40.4, 48, 48.4, 48.6].map((estimate) => {
    const week = weekOf(makePlan({ items: [makeWork({ estimate })] }), '2026-12-07', makeLoadRules({ loadOver: 120 }));
    return [week.share, week.tone];
  });
  assert.deepEqual(tones, [
    [69, 'under'],
    [70, 'ok'],
    [100, 'ok'],
    [101, 'ok'],
    [120, 'ok'],
    [121, 'over'],
    [122, 'over'],
  ]);
});

test('a week with no norm has no share of it: over when it holds hours, else no tone', () => {
  const rules = makeLoadRules({ hoursMonth: new Map([['dana', 0]]) });
  const week = loadOf(makePlan({ items: [makeWork()] }), rules)(makePerson());
  assert.deepEqual([week('2026-12-07').share, week('2026-12-07').tone], [null, 'over']);
  assert.deepEqual([week('2026-12-14').share, week('2026-12-14').tone], [null, null]);
});

test('a person is over capacity in each week from this one, within the horizon, in whole hours against the whole norm', () => {
  const items = [makeWork({ start: '2026-11-30', due: '2026-12-18', estimate: 124 })];
  const plan = makePlan({ items, people: [makePerson({ norm: 36.6 })] });
  assert.deepEqual(overCapacity(plan, makeLoadRules({ horizonWeeks: 2 })), [
    { person: 'dana', name: 'Dana', week: '2026-11-30', hours: 41, norm: 37 },
    { person: 'dana', name: 'Dana', week: '2026-12-07', hours: 41, norm: 37 },
  ]);
});

test('over capacity are only the people with open work, not switched off, in the plan’s order', () => {
  const people = [makePerson({ id: 'omar' }), makePerson({ id: 'lena' }), makePerson(), makePerson({ id: 'ivo' })];
  const items = [
    makeWork({ estimate: 50 }),
    makeWork({ assignee: 'lena', estimate: 50 }),
    makeWork({ assignee: 'omar', estimate: 50 }),
  ];
  const worklogs = [makeWorklog({ person: 'ivo', hours: 60 })];
  const done = makeWork({ assignee: 'ivo', cat: 'done' });
  const plan = makePlan({ people, items: [...items, done], worklogs });
  const over = overCapacity(plan, makeLoadRules({ hiddenPeople: ['lena'] }));
  assert.deepEqual(
    over.map(({ person, week }) => `${person} ${week}`),
    ['omar 2026-12-07', 'dana 2026-12-07'],
  );
});
