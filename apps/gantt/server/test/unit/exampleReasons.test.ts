// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What tells the example's time off from a person's own: the reason its first line gives, whatever was made of it since.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isOfExample, reasonOf } from '../../src/application/exampleReasons.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';

/** Whether time off whose history gives these reasons, one a line, is the example's. */
function isExamples(...reasons: readonly string[]): boolean {
  const at = '2026-12-03T14:05';
  const log = reasons.map((comment) => ({ ...makeTimeOffChange('timeOff.ask'), comment, at }));
  return isOfExample(makeKeptTimeOff({ log }));
}

test('time off asked for with the example, or as it moved on to a later day, is the example’s', () => {
  const [first, later] = [
    reasonOf({ after: null, upTo: '2026-12-03' }),
    reasonOf({ after: '2026-12-03', upTo: '2027-01-04' }),
  ];
  assert.deepEqual([first, later], ['Set up with the demo', 'The demo moved on to 2027-01-04']);
  assert.deepEqual([isExamples(first), isExamples(later), isExamples(first, 'We ship')], [true, true, true]);
});

test('time off a person asked for in words of their own, or with no history, is not the example’s', () => {
  const own = ['', 'Trip', 'Set up with the demo team', 'We Set up with the demo', 'The demo moved on to Monday'];
  assert.deepEqual(
    own.map((reason) => isExamples(reason)),
    [false, false, false, false, false],
  );
  assert.deepEqual([isExamples(), isExamples('Trip', 'Set up with the demo')], [false, false]);
});
