// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The load's rules for every piece of work and every absence, not only those of `workload.test.ts` and
 * `capacity.test.ts`: a piece of work's hours, week by week, add up to what is left of it, none lost and none twice;
 * and a week's norm stays between nothing and the weekly norm whatever the time off.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { dayNumber, isoDay, isWeekday, mondayOf, workingDays } from '../src/days.ts';
import { loadOf } from '../src/load.ts';
import { plannedIn, workOf } from '../src/workload.ts';
import { makeLoadRules, makePerson, makePlan, makeTimeOff, makeWork } from './plans.ts';

/** A day of 2026 or 2027, as a day number. */
const days = fc.integer({ min: dayNumber('2026-01-01'), max: dayNumber('2027-12-31') });

/** A piece of work: its first day, how many days it runs, its estimate and the hours spent on it. */
const pieces = fc.tuple(days, fc.nat({ max: 40 }), fc.integer({ min: 1, max: 200 }), fc.nat({ max: 250 }));

test.prop([pieces])(
  'a piece of work’s hours, week by week, add up to what is left of it',
  ([from, length, estimate, spent]) => {
    const work = makeWork({ start: isoDay(from), due: isoDay(from + length), estimate, spent });
    const spreads = workOf([work])('dana', isWeekday);
    let total = 0;
    for (let monday = mondayOf(from); monday <= from + length; monday += 7) total += plannedIn(spreads, monday);
    const left = workingDays(from, from + length) === 0 ? 0 : Math.max(0, estimate - spent);
    assert.ok(Math.abs(total - left) < 1e-9, `${String(total)} hours planned of ${String(left)} left`);
  },
);

/** An absence: its first day, how many days it runs, and its hours when it is part of a day. */
const absences = fc.tuple(days, fc.nat({ max: 10 }), fc.option(fc.integer({ min: -2, max: 12 })));

test.prop([fc.array(absences, { maxLength: 6 }), fc.integer({ min: 1, max: 60 }), days])(
  'a week’s norm is never below nothing nor above the weekly norm',
  (away, norm, day) => {
    const timeOff = away.map(([from, length, hours]) =>
      makeTimeOff({ from: isoDay(from), to: isoDay(from + length), hours }),
    );
    const week = loadOf(makePlan({ timeOff }), makeLoadRules())(makePerson({ norm }))(isoDay(mondayOf(day)));
    assert.deepEqual([week.norm >= 0, week.norm <= norm], [true, true]);
  },
);
