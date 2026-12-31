// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What leaves with the example: its records up to the later of today and the day it was caught up to. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { exampleLeaving } from '../../src/application/example.ts';
import { makeEmail } from '../factories.ts';
import { MemoryStudio } from '../memoryStudio.ts';

/** The day whose records left, for an example deleted on 2026-12-21 and last caught up to this day (undefined: never said). */
function leftUpTo(caughtUpTo: string | undefined): string | undefined {
  const studio = new MemoryStudio();
  exampleLeaving(studio, { by: makeEmail('nadia'), today: '2026-12-21', caughtUpTo });
  return studio.spans.at(-1)?.upTo;
}

test('an example made before the days it was caught up to were kept leaves with its records up to today', () => {
  assert.equal(leftUpTo(undefined), '2026-12-21');
});

test('an example leaves with every record it was given, also those of a day later than today here', () => {
  assert.deepEqual([leftUpTo('2026-12-18'), leftUpTo('2026-12-22')], ['2026-12-21', '2026-12-22']);
});
