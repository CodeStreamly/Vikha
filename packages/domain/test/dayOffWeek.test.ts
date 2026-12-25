// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Work on its assignee's day off, by the days they work: a week set for them counts from its day, Monday to Friday
 * otherwise.
 *
 * @remarks
 * The work runs from Thursday 10 to Monday 14 Dec 2026.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dateProblems } from '../src/dateProblems.ts';
import type { GanttPerson } from '../src/plan.ts';
import { factsOf } from '../src/planFacts.ts';
import type { Problem } from '../src/problem.ts';
import { makePerson, makePlan, makeProblemSettings, makeTimeOff, makeWork } from './plans.ts';

/** What the day off of the work tells, its assignee off on all five of its days, on a plan of these people. */
function toldWith(people: readonly GanttPerson[]): Problem['args'][] {
  const work = makeWork({ start: '2026-12-10', due: '2026-12-14' });
  const timeOff = [makeTimeOff({ from: '2026-12-10', to: '2026-12-14' })];
  const facts = factsOf(makePlan({ items: [work], timeOff, people: [...people] }));
  return dateProblems(work, [facts, makeProblemSettings()]).map(({ args }) => args);
}

/** Dana, on a week of these hours from Monday, set for her from this day. */
function makeDanaOn(hours: number[], from = '2026-12-01'): GanttPerson {
  return makePerson({ weeks: [{ from, hours }] });
}

/** A week with a Saturday worked, and one of Tuesday to Thursday. */
const [WITH_SATURDAY, MIDWEEK] = [
  [8, 8, 8, 8, 8, 4, 0],
  [0, 8, 8, 8, 0, 0, 0],
];

test('a day off counts on each day the week set for the person works, a Saturday too, and on no other', () => {
  const told = [makePerson(), makeDanaOn(WITH_SATURDAY), makeDanaOn(MIDWEEK)].map((dana) => toldWith([dana]));
  assert.deepEqual(told, [
    [{ person: 'dana', date: '2026-12-10', n: 3 }],
    [{ person: 'dana', date: '2026-12-10', n: 4 }],
    [{ person: 'dana', date: '2026-12-10', n: 1 }],
  ]);
});

test('a week set from a day in the middle of the work counts from that day alone', () => {
  assert.deepEqual(toldWith([makeDanaOn(MIDWEEK, '2026-12-12')]), [{ person: 'dana', date: '2026-12-10', n: 2 }]);
});

test('the week of another person changes nothing, and one the plan does not hold works Monday to Friday', () => {
  const other = { ...makeDanaOn(WITH_SATURDAY), id: 'omar' };
  const usual = [{ person: 'dana', date: '2026-12-10', n: 3 }];
  assert.deepEqual([toldWith([other, makePerson()]), toldWith([other]), toldWith([])], [usual, usual, usual]);
});

test('work wholly on days the person does not work has no day off', () => {
  assert.deepEqual(toldWith([makeDanaOn([0, 8, 8, 0, 0, 0, 0])]), []);
});
