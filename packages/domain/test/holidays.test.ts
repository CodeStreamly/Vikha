// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Public holidays by country (#425): a person's days off are those of their own country, else of the workspace's, with
 * what the workspace changed of the list, and their week is counted from them.
 *
 * @remarks
 * The holidays read here are of 2026: Tuesday 8 Dec in Poland, Wednesday 9 Dec in Germany, Saturday 12 Dec in both.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PublicHolidays } from '../src/holidays.ts';
import { loadOf } from '../src/load.ts';
import type { GanttPerson } from '../src/plan.ts';
import type { TimeOffEntry } from '../src/timeOff.ts';
import { makeLoadRules, makePerson, makePlan, makeTimeOff } from './plans.ts';

/** The public holidays of a workspace in Poland, which changed nothing of its list. */
function makeHolidays(over: Partial<PublicHolidays> = {}): PublicHolidays {
  const [tuesday, wednesday] = ['2026-12-08', '2026-12-09'].map((date) => [{ date, name: 'A day' }]);
  const saturday = { date: '2026-12-12', name: 'A day' };
  const lists = { PL: [...(tuesday ?? []), saturday], DE: [...(wednesday ?? []), saturday] };
  return { country: 'PL', lists, off: [], own: [], ...over };
}

/** Who is asked about: their countries and weeks, their time off, and the workspace's public holidays. */
interface Asked {
  readonly person?: Partial<GanttPerson>;
  readonly holidays?: Partial<PublicHolidays>;
  readonly timeOff?: TimeOffEntry[];
}

/** The hours and the days off of Dana's weeks of 7 and 14 Dec 2026. */
function weeksOf({ person = {}, holidays = {}, timeOff = [] }: Asked): number[][] {
  const plan = makePlan({ timeOff, holidays: makeHolidays(holidays) });
  const weekOf = loadOf(plan, makeLoadRules())(makePerson(person));
  return ['2026-12-07', '2026-12-14'].map(weekOf).map(({ norm, offDays }) => [norm, offDays]);
}

/** Dana in this country from a day on, the first of December unless told. */
function inCountry(country: string | null, from = '2026-12-01'): Partial<GanttPerson> {
  return { countries: [{ from, country }] };
}

test('AC1: the holidays of a person’s country on the days they work are taken from their capacity', () => {
  const saturdays = { ...inCountry('DE'), weeks: [{ from: '2026-12-07', hours: [8, 8, 0, 8, 8, 8, 0] }] };
  const read = [weeksOf({ person: inCountry('DE') }), weeksOf({ person: saturdays })];
  assert.deepEqual(read, [
    [
      [32, 1],
      [40, 0],
    ],
    [
      [32, 1],
      [40, 0],
    ],
  ]);
});

test('AC2: with no country of their own, or the workspace’s chosen again, a person has the workspace’s holidays', () => {
  const [polish, none] = [weeksOf({}), weeksOf({ holidays: { country: 'none' } })];
  assert.deepEqual(
    [polish[0], none[0]],
    [
      [32, 1],
      [40, 0],
    ],
  );
  assert.deepEqual(weeksOf({ person: inCountry(null) }), polish);
  assert.deepEqual(weeksOf({ person: inCountry('none') })[0], [40, 0]);
});

test('AC3: a day the workspace works on is off for nobody, one it adds is off for everyone', () => {
  const holidays = { off: ['2026-12-08', '2026-12-09'], own: [{ date: '2026-12-15', name: 'A bridge' }] };
  const everyone = [{}, inCountry('DE'), inCountry('none')].map((person) => weeksOf({ person, holidays }));
  const changed = [
    [40, 0],
    [32, 1],
  ];
  assert.deepEqual(everyone, [changed, changed, changed]);
});

test('AC3: a day both worked on and added is off, for everyone', () => {
  const holidays = { off: ['2026-12-08'], own: [{ date: '2026-12-08', name: 'Moved' }] };
  assert.deepEqual(weeksOf({ person: inCountry('DE'), holidays })[0], [24, 2]);
});

test('AC4: a holiday inside a person’s time off is one day off, whole or a part of it', () => {
  const [whole, part] = [
    makeTimeOff({ from: '2026-12-08' }),
    makeTimeOff({ from: '2026-12-08', to: '2026-12-08', hours: 3 }),
  ];
  assert.deepEqual(
    [weeksOf({ timeOff: [whole] })[0], weeksOf({ timeOff: [part] })[0]],
    [
      [24, 2],
      [32, 1],
    ],
  );
});

test('AC5: a country counts from its day until the next one’s, and the past stays as it was', () => {
  const moved = (from: string): number[] | undefined => weeksOf({ person: inCountry('DE', from) })[0];
  assert.deepEqual(
    [moved('2026-12-08'), moved('2026-12-09'), moved('2026-12-10')],
    [
      [32, 1],
      [24, 2],
      [32, 1],
    ],
  );
  const back = {
    countries: [
      { from: '2026-12-09', country: null },
      { from: '2026-12-01', country: 'DE' },
    ],
  };
  const oldestFirst = { countries: [...back.countries].reverse() };
  assert.deepEqual(
    [weeksOf({ person: back })[0], weeksOf({ person: oldestFirst })[0]],
    [
      [40, 0],
      [40, 0],
    ],
  );
});

test('a plan with no public holidays, and a country with no list, take nothing', () => {
  const plan = makePlan();
  const { norm, offDays } = loadOf(plan, makeLoadRules())(makePerson(inCountry('PL')))('2026-12-07');
  assert.deepEqual([norm, offDays, weeksOf({ person: inCountry('US') })[0]], [40, 0, [40, 0]]);
});
