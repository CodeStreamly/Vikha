// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The days of leave a person has, used, waiting and left (#426) in `@vikha/domain` are the design system's `GanttLeave`,
 * for every plan, so an agent is told what the page shows.
 *
 * @remarks
 * The rule is run from the vendored bundle's own source (`test/design.ts`), on people and leave drawn at random around a
 * new year.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { addDays, leaveYearsOf, TIME_OFF_KINDS, TIME_OFF_STATES } from '@vikha/domain';
import { crossed, day, designed } from '../design.ts';
import { holidays, person } from '../drawnPeople.ts';

/** Time off of Dana's: of any kind, wherever it stands, on up to three weeks, whole days or a part of each. */
function makeDrawnTimeOff() {
  return fc
    .record({
      from: day,
      length: fc.nat({ max: 20 }),
      hours: fc.option(fc.constantFrom(0.5, 3, 7.5, 8), { nil: null }),
      kind: fc.constantFrom('leave' as const, ...TIME_OFF_KINDS),
      state: fc.constantFrom('approved' as const, ...TIME_OFF_STATES),
    })
    .map(({ length, ...one }) => ({ ...one, person: 'dana', to: addDays(one.from, length), note: '' }));
}

/** Dana, her days of leave a year or none set, her time off, the plan's day and its public holidays or none. */
function makeDrawnLeave() {
  const days = fc.nat({ max: 60 }).map((halves) => ({ days: halves / 2 }));
  return fc.record({
    today: day,
    dana: person,
    leave: fc.option(days, { nil: null }),
    timeOff: fc.array(makeDrawnTimeOff(), { maxLength: 5 }),
    listed: fc.record({ holidays }, { requiredKeys: [] }),
  });
}

/** This year's leave and next year's as the page lists them on a person's card, by the bundle's own rule. */
const LISTED = `const year = Number(input.today.slice(0, 4));
  return [year, year + 1].map((y) => NS.GanttLeave.balance(input, 'dana', y))
    .filter((b) => b && (b.year === year || b.used || b.waiting));`;

test.prop([makeDrawnLeave()], { numRuns: 400 })(
  'AC1 AC2 AC5: a person’s leave of this year and the next is the design system’s',
  ({ today, dana: { known, hoursMonth }, leave, timeOff, listed }) => {
    const dana = { id: 'dana', name: 'Dana', short: 'D', ...known, leave };
    const plan = { today, timeOff, ...listed };
    const expected = designed(LISTED, { ...plan, people: [{ ...dana, hoursMonth }] });
    assert.deepEqual(crossed(leaveYearsOf(plan, dana, hoursMonth)), expected);
  },
);
