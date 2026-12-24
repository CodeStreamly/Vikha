// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The working weeks a card keeps (#424): in the order of their days, one that repeats the week before it left out, one
 * from the same day in place of the other, and what is no week refused for its field.
 */
import assert from 'node:assert/strict';
import type { PersonWeek } from '@vikha/domain';
import { test } from 'vitest';
import { changedCard } from '../../src/domain/keepingCards.ts';
import { weeksOf } from '../../src/domain/keepingWeeks.ts';
import { FieldRefusedError } from '../../src/domain/recording.ts';
import { makeCardChanging, makeCardFields, makeCardSent, makeKeptCard, makeWeek } from '../cards.ts';

/** Five days of eight hours. */
const FULL = [8, 8, 8, 8, 8, 0, 0];

test('AC2: the weeks are kept the earliest first, one with the hours of the week before it left out', () => {
  const [first, second, last] = [makeWeek(), makeWeek({ from: '2026-12-14' }), makeWeek({ from: '2027-01-04' })];
  assert.deepEqual(weeksOf([last, { ...second, hours: FULL }, first]), [first, { ...second, hours: FULL }, last]);
  assert.deepEqual(weeksOf([last, second, first]), [first]);
  assert.deepEqual(weeksOf([]), []);
});

test('AC2: a set week is told with what the weeks were before, and the rest of the card stays', () => {
  const held = makeKeptCard({ weeks: [makeWeek()] });
  const weeks = [makeWeek(), makeWeek({ from: '2026-12-21', hours: FULL })];
  const { card, step } = changedCard(held, { ...makeCardSent(), weeks }, makeCardChanging());
  assert.deepEqual([card, step.before], [{ ...makeCardFields(), weeks }, { weeks: [makeWeek()] }]);
});

test('AC2: a card sent without its weeks leaves them as they were', () => {
  const held = makeKeptCard({ weeks: [makeWeek()] });
  const { card, step } = changedCard(held, makeCardSent({ role: 'Lead' }), makeCardChanging());
  assert.deepEqual([card.weeks, step.before], [[makeWeek()], { role: 'Developer' }]);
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
