// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The decisions put into the plan beside its money: as kept, each about the project as it is now, and none where
 * nobody keeps them.
 */
import assert from 'node:assert/strict';
import type { GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { withRecords } from '../../src/application/planRecords.ts';
import type { DecisionsStore } from '../../src/application/ports.ts';
import { makeCheckDecision, makeDismissed, MemoryDecisions } from '../decisions.ts';
import { makeEmptyPlan } from '../planning.ts';
import { MemoryPayments } from '../support.ts';

/** The plan with these decisions put in, its project «draft» known as the site now. */
async function recorded(decisions: DecisionsStore | null): Promise<GanttPlan> {
  const now = (project: string | null): string | null => (project === 'draft' ? 'site' : project);
  return (await withRecords(makeEmptyPlan(), { payments: new MemoryPayments(), decisions }, now)).plan;
}

test('AC5: the decisions are in the plan, each about the project as it is now', async () => {
  const marks = { 'AC-1': { noDate: true } };
  const checks = [makeCheckDecision({ project: 'draft' }), makeCheckDecision({ project: null })];
  const plan = await recorded(new MemoryDecisions({ checks, dismissed: [makeDismissed({ project: 'draft' })], marks }));
  assert.deepEqual(
    [plan.checks, plan.dismissed, plan.marks],
    [[makeCheckDecision(), makeCheckDecision({ project: null })], [makeDismissed()], marks],
  );
});

test('a plan of a copy that keeps no decisions holds none', async () => {
  const plan = await recorded(null);
  assert.deepEqual(
    ['checks', 'dismissed', 'marks'].filter((part) => part in plan),
    [],
  );
});
