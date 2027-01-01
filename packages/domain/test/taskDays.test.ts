// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day a task's work began: its first hours or its first move into work, whichever came first, else the day it was
 * made when it was made in work already.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { dayBegan, isUnbegun, type StatusMove } from '../src/taskDays.ts';
import { WORK_MEANINGS, type WorkMeaning } from '../src/work.ts';
import { makeWorkKnown } from './tasks.ts';

/** A move on this day of December between statuses of these meanings. */
function moved(day: number, from: WorkMeaning, to: WorkMeaning): StatusMove {
  return { on: `2026-12-${String(day).padStart(2, '0')}`, from, to };
}

test('work of the tests was made to be done, with no move and no hours', () => {
  assert.deepEqual(makeWorkKnown(), { made: '2026-12-01', madeAs: 'todo', moves: [], firstHours: null });
});

test('AC1: work is not begun in a status that means later, to do or blocked', () => {
  assert.deepEqual(WORK_MEANINGS.filter(isUnbegun), ['backlog', 'todo', 'blocked']);
});

/** What a task was made as with nothing more known, and the day its work began. */
const MADE: readonly (readonly [WorkMeaning, string | null])[] = [
  ['backlog', null],
  ['todo', null],
  ['blocked', null],
  ['progress', '2026-12-01'],
  ['review', '2026-12-01'],
  ['waiting', '2026-12-01'],
  ['done', null],
  ['canceled', null],
];

for (const [madeAs, began] of MADE) {
  test(`AC1: a task made straight as ${madeAs} began ${began ?? 'on no known day'}`, () => {
    assert.equal(dayBegan(makeWorkKnown({ madeAs })), began);
  });
}

test('AC1: a day it was made that nobody knows is no beginning', () => {
  assert.equal(dayBegan(makeWorkKnown({ madeAs: 'progress', made: null })), null);
});

/** The moves of a task made to be done, and the day its work began. */
const MOVES: readonly (readonly [string, readonly StatusMove[], string | null])[] = [
  ['taken into work', [moved(4, 'todo', 'progress')], '2026-12-04'],
  ['taken from later', [moved(4, 'backlog', 'review')], '2026-12-04'],
  ['finished straight from to do', [moved(4, 'todo', 'done')], '2026-12-04'],
  ['only put among those to do', [moved(3, 'backlog', 'todo')], null],
  ['only blocked', [moved(3, 'todo', 'blocked')], null],
  ['blocked before anybody took it', [moved(3, 'todo', 'blocked'), moved(5, 'blocked', 'progress')], '2026-12-05'],
  ['put back to be done', [moved(4, 'todo', 'progress'), moved(6, 'progress', 'todo')], '2026-12-04'],
  ['taken twice, the later told first', [moved(9, 'todo', 'progress'), moved(4, 'todo', 'progress')], '2026-12-04'],
  ['cancelled before anybody took it', [moved(4, 'todo', 'canceled')], null],
  ['cancelled while it was blocked', [moved(4, 'blocked', 'canceled')], null],
  ['cancelled and then said to be done', [moved(4, 'todo', 'canceled'), moved(5, 'canceled', 'done')], null],
  ['made finished, then opened into work', [moved(4, 'done', 'review')], '2026-12-04'],
  ['made finished, then put back to be done', [moved(4, 'done', 'todo')], null],
  ['last seen to do and finished from work', [moved(2, 'todo', 'todo'), moved(20, 'progress', 'done')], '2026-12-20'],
  ['left waiting for somebody to be blocked', [moved(6, 'waiting', 'blocked')], '2026-12-06'],
];

for (const [name, moves, began] of MOVES) {
  test(`AC1: a task ${name} began ${began ?? 'on no known day'}`, () => {
    assert.equal(dayBegan(makeWorkKnown({ moves })), began);
  });
}

test('AC1: hours logged before the move are the beginning, and hours after it are not', () => {
  const moves = [moved(4, 'todo', 'progress')];
  assert.equal(dayBegan(makeWorkKnown({ moves, firstHours: '2026-12-02' })), '2026-12-02');
  assert.equal(dayBegan(makeWorkKnown({ moves, firstHours: '2026-12-08' })), '2026-12-04');
});

test('AC1: hours logged begin a task made finished, and one still to be done', () => {
  assert.equal(dayBegan(makeWorkKnown({ madeAs: 'done', firstHours: '2026-11-20' })), '2026-11-20');
  assert.equal(dayBegan(makeWorkKnown({ firstHours: '2026-12-03' })), '2026-12-03');
});

test('AC1: a task made in work that has earlier hours began with them', () => {
  assert.equal(dayBegan(makeWorkKnown({ madeAs: 'progress', firstHours: '2026-11-28' })), '2026-11-28');
});

/** What a status may mean. */
const means = fc.constantFrom(...WORK_MEANINGS);

/** Moves within these days of December. */
const movesIn = (min: number, max: number): fc.Arbitrary<StatusMove[]> =>
  fc.array(fc.tuple(fc.integer({ min, max }), means, means).map((move) => moved(...move)));

test.prop([means, movesIn(1, 15), movesIn(16, 31)])(
  'once the work has begun, no later move changes the day',
  (madeAs, before, after) => {
    const began = dayBegan(makeWorkKnown({ madeAs, moves: before }));
    fc.pre(began !== null);
    assert.equal(dayBegan(makeWorkKnown({ madeAs, moves: [...after, ...before] })), began);
  },
);
