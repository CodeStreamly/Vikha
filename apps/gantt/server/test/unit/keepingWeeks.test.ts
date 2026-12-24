// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The working weeks a card keeps (#424): in the order of their days, one that repeats the week before it left out, one
 * from the same day in place of the other, and what is no week refused for its field.
 */
import assert from 'node:assert/strict';
import type { PersonWeek } from '@vikha/domain';
import { test } from 'vitest';
import { weeksOf } from '../../src/domain/keepingWeeks.ts';
import { FieldRefusedError } from '../../src/domain/recording.ts';
import { makeWeek } from '../cards.ts';
import { assertLeftAsHeld, assertSetOver } from '../savedCards.ts';

/** Five days of eight hours. */
const FULL = [8, 8, 8, 8, 8, 0, 0];

test('AC2: the weeks are kept the earliest first, one with the hours of the week before it left out', () => {
  const [first, second, last] = [makeWeek(), makeWeek({ from: '2026-12-14' }), makeWeek({ from: '2027-01-04' })];
  assert.deepEqual(weeksOf([last, { ...second, hours: FULL }, first]), [first, { ...second, hours: FULL }, last]);
  assert.deepEqual(weeksOf([last, second, first]), [first]);
  assert.deepEqual(weeksOf([]), []);
});

test('AC2: a set week is told with what the weeks were before, and the rest of the card stays', () => {
  const full = makeWeek({ from: '2026-12-21', hours: FULL });
  assertSetOver({ weeks: [makeWeek()] }, { weeks: [makeWeek(), full] });
});

test('AC2: a card sent without its weeks leaves them as they were', () => {
  assertLeftAsHeld({ weeks: [makeWeek()] });
});

/** The field these weeks are refused for. */
function refusedField(...weeks: readonly PersonWeek[]): string {
  try {
    weeksOf(weeks);
    return 'kept';
  } catch (error: unknown) {
    return error instanceof FieldRefusedError ? error.field : String(error);
  }
}

test('a week is the hours of seven days, none to twenty-four on each, and one alone counts from a day', () => {
  assert.deepEqual(
    [
      refusedField(makeWeek({ hours: [24, 0, 0, 0, 0, 0, 0] })),
      refusedField(makeWeek({ hours: [24.5, 0, 0, 0, 0, 0, 0] })),
      refusedField(makeWeek({ hours: [-1, 0, 0, 0, 0, 0, 0] })),
      refusedField(makeWeek({ hours: [8, 8, 8, 8, 8] })),
      refusedField(makeWeek(), makeWeek({ hours: FULL })),
    ],
    ['kept', 'week', 'week', 'week', 'weekFrom'],
  );
});

test('a refused week says what is wrong with it', () => {
  assert.throws(() => weeksOf([makeWeek({ hours: [8, 8, 8, 8, 8] })]), {
    message: 'the hours of a day are from none to 24',
  });
  assert.throws(() => weeksOf([makeWeek(), makeWeek({ hours: FULL })]), {
    message: 'two cannot count from one day',
  });
});
