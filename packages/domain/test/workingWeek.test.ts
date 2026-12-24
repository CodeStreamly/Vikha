// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's own working week (#424): their capacity, their load and their time off are counted from the days they work
 * and the hours on each, from the day the week counts from, and what was before stays as it was.
 *
 * @remarks
 * Every week read here is around Monday 7 Dec 2026, a week after the plan's own.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dayNumber } from '../src/days.ts';
import { loadOf, type WeekLoad } from '../src/load.ts';
import type { GanttItem, GanttPerson } from '../src/plan.ts';
import type { TimeOffEntry } from '../src/timeOff.ts';
import { workdaysOf } from '../src/workingWeek.ts';
import { makeLoadRules, makePerson, makePlan, makeTimeOff, makeWork } from './plans.ts';

/** Four long days, from Monday to Thursday. */
const FOUR_DAYS = [10, 10, 10, 10, 0, 0, 0];

/** Three hours on Friday and five on Saturday. */
const WEEKEND = [0, 0, 0, 0, 3, 5, 0];

/** What a person's weeks are read from beside the person. */
interface Around {
  readonly timeOff?: TimeOffEntry[];
  readonly items?: GanttItem[];
  readonly hoursMonth?: number;
}

/** Dana's weeks of 30 Nov, 7 and 14 Dec 2026, with these weeks set for them. */
function weeksOf(weeks: GanttPerson['weeks'], { hoursMonth, ...plan }: Around = {}): WeekLoad[] {
  const rules = makeLoadRules({ hoursMonth: new Map(hoursMonth === undefined ? [] : [['dana', hoursMonth]]) });
  const person = makePerson(weeks === undefined ? {} : { weeks });
  return ['2026-11-30', '2026-12-07', '2026-12-14'].map(loadOf(makePlan(plan), rules)(person));
}

/** The norms of Dana's three weeks. */
function normsOf(...asked: Parameters<typeof weeksOf>): number[] {
  return weeksOf(...asked).map(({ norm }) => norm);
}

test('AC1: with no week set a person works Monday to Friday, eight hours a day', () => {
  const { isOn, hoursOn } = workdaysOf(makePerson({ norm: 0 }), undefined);
  const days = Array.from({ length: 7 }, (_, place) => dayNumber('2026-12-07') + place);
  assert.deepEqual(days.map(isOn), [true, true, true, true, true, false, false]);
  assert.deepEqual(days.filter(isOn).map(hoursOn), [8, 8, 8, 8, 8]);
  assert.deepEqual(
    [normsOf(undefined), normsOf([])],
    [
      [40, 40, 40],
      [40, 40, 40],
    ],
  );
});

test('AC2: a week counts from its day until the next one’s, and what was before stays as it was', () => {
  assert.deepEqual(normsOf([{ from: '2026-12-07', hours: WEEKEND }]), [40, 8, 8]);
  assert.deepEqual(normsOf([{ from: '2026-12-09', hours: FOUR_DAYS }]), [40, 36, 40]);
  const later = { from: '2026-12-14', hours: WEEKEND };
  const earlier = { from: '2026-12-07', hours: FOUR_DAYS };
  assert.deepEqual(
    [normsOf([later, earlier]), normsOf([earlier, later])],
    [
      [40, 40, 8],
      [40, 40, 8],
    ],
  );
});

test('AC2: work is spread over the days its person works, over the weekdays when they work on none of them', () => {
  const planned = (start: string, due: string): number[] =>
    weeksOf([{ from: '2026-12-07', hours: WEEKEND }], { items: [makeWork({ start, due, estimate: 12 })] }).map(
      (week) => week.planned,
    );
  assert.deepEqual(planned('2026-12-07', '2026-12-18'), [0, 8, 4]);
  assert.deepEqual(planned('2026-12-05', '2026-12-08'), [0, 12, 0]);
  assert.deepEqual(planned('2026-12-12', '2026-12-13'), [0, 12, 0]);
});

test('AC3: time off takes nothing for a day the person does not work', () => {
  const weeks = [{ from: '2026-12-07', hours: FOUR_DAYS }];
  const away = (from: string, to: string, hours: number | null = null): unknown => {
    const [, week] = weeksOf(weeks, { timeOff: [makeTimeOff({ from, to, hours })] });
    return [week?.norm, week?.offDays, week?.offHours];
  };
  assert.deepEqual(away('2026-12-11', '2026-12-13'), [40, 0, 0]);
  assert.deepEqual(away('2026-12-10', '2026-12-13'), [30, 1, 0]);
  assert.deepEqual(away('2026-12-11', '2026-12-11', 3), [40, 0, 0]);
  assert.deepEqual(away('2026-12-10', '2026-12-10', 12), [30, 0, 10]);
});

test('AC3: a Saturday a person works is a day off as any other', () => {
  const timeOff = [makeTimeOff({ from: '2026-12-12', to: '2026-12-13' })];
  const [, week] = weeksOf([{ from: '2026-12-07', hours: WEEKEND }], { timeOff });
  assert.deepEqual([week?.norm, week?.offDays], [3, 1]);
});

test('AC4: the hours a month set before keep a person’s load until a week is set for them', () => {
  const byMonth = normsOf(undefined, { hoursMonth: 168 });
  const [before, ...own] = normsOf([{ from: '2026-12-07', hours: FOUR_DAYS }], { hoursMonth: 168 });
  assert.deepEqual([byMonth[0], before, own], [37.2, 37.2, [40, 40]]);
});

test('a week with no hours is a person who does not work: nothing of theirs is counted', () => {
  const [, week] = weeksOf([{ from: '2026-12-07', hours: [0, 0, 0, 0, 0, 0, 0] }], { timeOff: [makeTimeOff()] });
  assert.deepEqual([week?.norm, week?.offDays, week?.tone], [0, 0, null]);
});

test('a week that holds hours for its first days only leaves the days after them not worked', () => {
  const short = makePerson({ weeks: [{ from: '2026-12-07', hours: [6, 6, 6] }] });
  const { isOn, hoursOn } = workdaysOf(short, undefined);
  const days = Array.from({ length: 7 }, (_, place) => dayNumber('2026-12-07') + place);
  assert.deepEqual(days.map(isOn), [true, true, true, false, false, false, false]);
  assert.deepEqual(days.map(hoursOn), [6, 6, 6, 0, 0, 0, 0]);
});
