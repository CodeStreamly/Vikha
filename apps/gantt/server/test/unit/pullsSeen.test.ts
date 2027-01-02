// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a pull of the task source does to a person's mark: where the moment of the reading is told apart, one that brought
 * nothing new leaves the mark as it was, whenever it was made.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, PlanSync } from '@vikha/domain';
import { test } from 'vitest';
import { readingApart, seenMark } from '../../src/domain/seenMark.ts';
import { makeEmptyPlan, makeMilestone, makeViewer, viewerOver } from '../planning.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';
import { makeShown } from '../shown.ts';

/** How the pulls of these tests go: from a tracker, none failed. */
const SYNC: PlanSync = { source: 'Tracker', timezone: 'UTC' };

/** The owner's mark, its digest left out, over a plan with these parts, the moment of its reading told apart. */
function markOf(over: Partial<GanttPlan>): string {
  const { built } = readingApart({ plan: makeEmptyPlan(over), notes: [] });
  const viewer = viewerOver(built.plan, makeViewer(ROLE_TEMPLATES.owner, null));
  return seenMark(makeShown({ built }), viewer, (text) => text);
}

/** Whether the mark over the plan pulled at this minute is the one over the plan pulled at 14:05. */
function isAsAt1405(asOf: string, over: Partial<GanttPlan> = {}): boolean {
  return markOf({ asOf, sync: SYNC, ...over }) === markOf({ asOf: '2026-12-03T14:05', sync: SYNC });
}

test('a pull that brought nothing new moves no mark, a minute, an hour or a day after the one before', () => {
  const pulled = ['2026-12-03T14:06', '2026-12-03T14:30', '2026-12-03T15:05', '2026-12-04T14:05'];
  assert.deepEqual(
    pulled.map((asOf) => isAsAt1405(asOf)),
    [true, true, true, true],
  );
});

test('a pull that failed, one that read a part, and one that brought a change move the mark', () => {
  const later = '2026-12-03T14:20';
  const [failed, part] = [{ ...SYNC, failure: 'silent' } as const, { ...SYNC, failure: 'part' } as const];
  assert.deepEqual(
    [
      isAsAt1405(later, { sync: failed }),
      isAsAt1405(later, { sync: part }),
      isAsAt1405(later, { items: [makeMilestone()] }),
    ],
    [false, false, false],
  );
});

test('where no tracker is read, the moment told is of the last change made in Vikha, and each one moves the mark', () => {
  assert.notEqual(markOf({ asOf: '2026-12-03T14:05' }), markOf({ asOf: '2026-12-03T14:06' }));
});

test('the moment told apart is of the reading; none where no tracker is read, and none before the first pull', () => {
  const plans = [{ asOf: '2026-12-03T14:05', sync: SYNC }, { asOf: '2026-12-03T14:05' }, { asOf: '', sync: SYNC }];
  const apart = plans.map((over) => readingApart({ plan: makeEmptyPlan(over), notes: [] }));
  assert.deepEqual(
    apart.map(({ built, readAt }) => [built.plan.asOf, readAt]),
    [
      ['', '2026-12-03T14:05'],
      ['2026-12-03T14:05', null],
      ['', null],
    ],
  );
});
