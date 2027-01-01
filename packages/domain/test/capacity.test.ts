// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A week's norm, as the design system's `GanttRules.weeklyLoad` counts it: the weekly norm, or the hours a month spread
 * over each month's working days, less whole days off and the hours of part-day absences, to a tenth, never below zero.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { loadOf } from '../src/load.ts';
import type { GanttPerson } from '../src/plan.ts';
import { TIME_OFF_STATES, type TimeOffEntry } from '../src/timeOff.ts';
import { makeLoadRules, makePerson, makePlan, makeTimeOff } from './plans.ts';

/** Dana's norm in the weeks of 30 Nov and 7 Dec 2026, with this time off and these hours a month. */
function normsOf(timeOff: TimeOffEntry[], hoursMonth?: number, person: GanttPerson = makePerson()): number[] {
  const rules = makeLoadRules({ hoursMonth: new Map(hoursMonth === undefined ? [] : [['dana', hoursMonth]]) });
  const week = loadOf(makePlan({ timeOff }), rules)(person);
  return ['2026-11-30', '2026-12-07'].map((monday) => week(monday).norm);
}

test('a week’s norm is the weekly norm less a fifth of it for each working day off', () => {
  assert.deepEqual(normsOf([]), [40, 40]);
  assert.deepEqual(normsOf([makeTimeOff()]), [40, 32]);
  assert.deepEqual(normsOf([makeTimeOff({ from: '2026-12-04', to: '2026-12-08' })]), [32, 24]);
  assert.deepEqual(normsOf([makeTimeOff({ from: '2026-12-12', to: '2026-12-13' })]), [40, 40]);
  assert.deepEqual(normsOf([makeTimeOff({ person: 'omar' })]), [40, 40]);
});

test('a part-day absence takes its hours from the day it starts, summed on one day up to a working day', () => {
  const part = (hours: number, from = '2026-12-08'): TimeOffEntry => makeTimeOff({ from, to: from, hours });
  assert.deepEqual(normsOf([part(3)]), [40, 37]);
  assert.deepEqual(normsOf([part(3), part(2.5)]), [40, 34.5]);
  assert.deepEqual(normsOf([part(5), part(6)]), [40, 32]);
  assert.deepEqual(normsOf([part(0), part(-2)]), [40, 40]);
  assert.deepEqual(normsOf([part(3, '2026-12-12')]), [40, 40]);
  assert.deepEqual(normsOf([{ ...part(3), person: 'omar' }]), [40, 40]);
  assert.deepEqual(normsOf([part(3, '2026-12-09'), makeTimeOff()]), [40, 32]);
});

test('a person with no weekly norm has the usual forty hours, and a part-day absence takes up to eight of them', () => {
  const absent = makeTimeOff({ hours: 9 });
  assert.deepEqual(normsOf([absent], 100, makePerson({ norm: 0 })), [22.2, 13.7]);
  assert.deepEqual(normsOf([absent], undefined, makePerson({ norm: 0 })), [40, 32]);
});

test('hours a month spread over the month’s working days, a week across two months taking its share of each', () => {
  assert.deepEqual(normsOf([], 168), [37.2, 36.5]);
  assert.deepEqual(normsOf([makeTimeOff()], 168), [37.2, 29.2]);
  assert.deepEqual(normsOf([makeTimeOff({ hours: 2 })], 168), [37.2, 34.5]);
  assert.deepEqual(normsOf([], 0), [0, 0]);
});

test('a week says its working days off and the hours away on part of a day, to a tenth, a day off counting no hours', () => {
  const timeOff = [
    makeTimeOff({ person: 'omar', from: '2026-12-08', to: '2026-12-08' }),
    makeTimeOff({ from: '2026-12-10', to: '2026-12-13' }),
    makeTimeOff({ from: '2026-12-10', to: '2026-12-10', hours: 4 }),
    makeTimeOff({ from: '2026-12-08', to: '2026-12-08', hours: 1.25 }),
  ];
  const week = loadOf(makePlan({ timeOff }), makeLoadRules())(makePerson());
  const away = ['2026-11-30', '2026-12-07'].map((monday) => [week(monday).offDays, week(monday).offHours]);
  assert.deepEqual(away, [
    [0, 0],
    [2, 1.3],
  ]);
});

test('an absence that names no hours is whole days off, as one with none', () => {
  const away = { person: 'dana', from: '2026-12-09', to: '2026-12-10' };
  const week = loadOf({ today: '2026-12-03', items: [], timeOff: [away] }, makeLoadRules())(makePerson())('2026-12-07');
  assert.deepEqual([week.offDays, week.offHours, week.norm, week.logged], [2, 0, 24, 0]);
});

test('#423 AC1 AC3: only approved time off takes hours, whole days and part of one alike', () => {
  const norms = (over: Partial<TimeOffEntry>): (number | undefined)[] =>
    TIME_OFF_STATES.map((state) => normsOf([makeTimeOff({ state, ...over })])[1]);
  assert.deepEqual(
    [norms({}), norms({ hours: 2 })],
    [
      [40, 32, 40, 40],
      [40, 38, 40, 40],
    ],
  );
});

/** Dana's working days off in the weeks of 30 Nov, 7 and 14 Dec 2026, read on this day: away from `from`, back nobody knows when. */
function openDaysOff(today: string, from: string): number[] {
  const away = { person: 'dana', from, to: null };
  const week = loadOf({ today, items: [], timeOff: [away] }, makeLoadRules())(makePerson());
  return ['2026-11-30', '2026-12-07', '2026-12-14'].map((monday) => week(monday).offDays);
}

test('an absence with no known last day counts for a week from today, or from its first day while that is ahead', () => {
  assert.deepEqual(openDaysOff('2026-12-03', '2026-12-01'), [4, 3, 0]);
  assert.deepEqual(openDaysOff('2026-12-04', '2026-12-01'), [4, 4, 0]);
  assert.deepEqual(openDaysOff('2026-12-03', '2026-12-08'), [0, 4, 1]);
  assert.deepEqual(openDaysOff('2026-12-07', '2026-12-07'), [0, 5, 0]);
});

test('an absence for part of a day with no known last day takes its hours from its first day alone', () => {
  const away = { person: 'dana', from: '2026-12-08', to: null, hours: 3 };
  const week = loadOf({ today: '2026-12-03', items: [], timeOff: [away] }, makeLoadRules())(makePerson())('2026-12-07');
  assert.deepEqual([week.offDays, week.offHours, week.norm], [0, 3, 37]);
});
