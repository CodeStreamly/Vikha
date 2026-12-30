// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A part of the plan with no rule for who may see it reaches nobody, the owner included, until it has one. */
import assert from 'node:assert/strict';
import { USUAL_WORK, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeEmptyPlan, makeViewer } from '../planning.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

/** A plan holding every part it may, the charters too, and a part nobody wrote a rule for. */
function makeFullPlan(): GanttPlan {
  const unruled = { risks: [{ id: 'R-1' }] };
  const sync = { source: 'Board', timezone: 'Asia/Tbilisi' };
  const finance = { reporting: 'EUR', rates: {}, paidShare: 0.95 };
  const money = { finance, unplaced: [], paymentsAsOf: '2026-12-03T19:41' };
  const decided = { checks: [], dismissed: [], marks: {} };
  return makeEmptyPlan({
    ...money,
    ...decided,
    holidays: { country: 'GE', off: [], own: [], lists: {} },
    sync,
    charters: [{ project: 'site', state: 'draft' }],
    work: USUAL_WORK,
    ...unruled,
  });
}

test('the owner gets every part of the plan that has its rule, and none that has not', () => {
  const plan = makeFullPlan();
  const seen = Object.keys(planSeen(plan, makeViewer(ROLE_TEMPLATES.owner)));
  const missing = Object.keys(plan).filter((part) => !seen.includes(part));
  assert.deepEqual([missing.sort(), 'risks' in plan], [['charters', 'risks'], true]);
});
