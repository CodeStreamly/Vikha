// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Days of leave (#426): what a year gives, what approved leave used of it, what waits and what is left, each day counted
 * in its own year and only when the person works it.
 *
 * @remarks
 * The plan's day is Thursday 3 Dec 2026; 7 Dec is a Monday, and 1 Jan 2027 is a Friday.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { leaveYearsOf, type LeaveYear } from '../src/leaveDays.ts';
import type { GanttPerson, GanttPlan } from '../src/plan.ts';
import type { TimeOffEntry } from '../src/timeOff.ts';
import { makePerson, makePlan, makeTimeOff } from './plans.ts';

/** Dana's approved leave from Monday 7 to Friday 11 Dec 2026. */
function makeLeave(over: Partial<TimeOffEntry> = {}): TimeOffEntry {
  return makeTimeOff({ from: '2026-12-07', to: '2026-12-11', kind: 'leave', state: 'approved', ...over });
}

/** Dana's years of leave with this time off, 24 days a year unless told. */
function yearsOf(
  timeOff: TimeOffEntry[],
  person: Partial<GanttPerson> = {},
  holidays?: GanttPlan['holidays'],
): LeaveYear[] {
  const plan = makePlan({ timeOff, ...(holidays === undefined ? {} : { holidays }) });
  return leaveYearsOf(plan, makePerson({ leave: { days: 24 }, ...person }));
}

/** The leave of 2026, of 24 days, nothing of it used or waiting. */
function makeYear(over: Partial<LeaveYear> = {}): LeaveYear {
  return { year: 2026, days: 24, used: 0, waiting: 0, left: 24, ...over };
}

test('AC1: the days a year, those used, those waiting and those left are told for this calendar year', () => {
  const asked = makeLeave({ from: '2026-12-14', to: '2026-12-15', state: 'asked' });
  assert.deepEqual(yearsOf([makeLeave(), asked]), [makeYear({ used: 5, waiting: 2, left: 19 })]);
  assert.deepEqual(yearsOf([]), [makeYear()]);
});

test('AC1: with no days a year set, or taken back, nothing is counted, and none a year is a number like another', () => {
  const plan = makePlan({ timeOff: [makeLeave()] });
  assert.deepEqual([leaveYearsOf(plan, makePerson()), yearsOf([makeLeave()], { leave: null })], [[], []]);
  assert.deepEqual(yearsOf([], { leave: { days: 0 } }), [makeYear({ days: 0, left: 0 })]);
});

test('AC2: only the days the person works that are no public holiday of theirs are taken', () => {
  const twoWeeks = [makeLeave({ to: '2026-12-20' })];
  const weeks = [{ from: '2026-12-07', hours: [10, 10, 10, 10, 0, 0, 0] }];
  const lists = { PL: [{ date: '2026-12-08', name: 'A day' }], DE: [{ date: '2026-12-11', name: 'A day' }] };
  const holidays = { country: 'PL', lists, off: [], own: [] };
  const used = [
    yearsOf(twoWeeks),
    yearsOf(twoWeeks, { weeks }),
    yearsOf(twoWeeks, { weeks }, holidays),
    yearsOf(twoWeeks, { weeks, countries: [{ from: '2026-12-01', country: 'DE' }] }, holidays),
  ].map(([year]) => year?.used);
  assert.deepEqual(used, [10, 8, 7, 8]);
});

test('AC2: a part of a day takes its part of that day, by the hours the person works on it', () => {
  const part = [makeLeave({ to: '2026-12-07', hours: 3 })];
  const long = { weeks: [{ from: '2026-12-07', hours: [10, 0, 0, 0, 0, 0, 0] }] };
  assert.deepEqual([yearsOf(part)[0]?.used, yearsOf(part, long)[0]?.used], [0.38, 0.3]);
  const [byMonth] = leaveYearsOf(makePlan({ timeOff: part }), makePerson({ leave: { days: 24 } }), 92);
  assert.deepEqual([byMonth?.used, yearsOf([makeLeave({ to: '2026-12-07', hours: 9 })])[0]?.used], [0.75, 1]);
});

test('AC2: sick, unpaid and other time off, a colleague’s leave, and leave declined or taken back take nothing', () => {
  const nothing = [
    ...(['sick', 'unpaid', 'other'] as const).map((kind) => makeLeave({ kind })),
    ...(['declined', 'withdrawn'] as const).map((state) => makeLeave({ state })),
    ...[makeLeave({ person: 'pat' }), makeTimeOff()],
  ];
  assert.deepEqual(yearsOf(nothing), [makeYear()]);
});

test('AC3: approved leave made shorter, or taken back, gives its days back', () => {
  const used = [makeLeave(), makeLeave({ to: '2026-12-08' }), makeLeave({ state: 'withdrawn' })];
  assert.deepEqual(
    used.map((leave) => yearsOf([leave])[0]?.left),
    [19, 22, 24],
  );
});

test('AC4: leave approved beyond what a year gives leaves less than none', () => {
  assert.deepEqual(yearsOf([makeLeave()], { leave: { days: 4 } }), [makeYear({ days: 4, used: 5, left: -1 })]);
});

test('AC5: leave over the new year takes each day from its own year, and the next year shows once something is taken', () => {
  const over = { from: '2026-12-30', to: '2027-01-05' };
  const next = makeYear({ year: 2027 });
  assert.deepEqual(yearsOf([makeLeave(over)]), [makeYear({ used: 2, left: 22 }), { ...next, used: 3, left: 21 }]);
  assert.deepEqual(yearsOf([makeLeave({ ...over, state: 'asked' })]), [
    makeYear({ waiting: 2 }),
    { ...next, waiting: 3 },
  ]);
});
