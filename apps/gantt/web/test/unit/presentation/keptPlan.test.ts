// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The plan each draw hands GanttApp: the same object while the page shows the same opened plan, props with none as they are. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyPlan } from '../../../src/domain/plan.ts';
import { keepingPlan } from '../../../src/presentation/keptPlan.ts';

const onRefresh = (): Promise<never> => Promise.reject(new Error('unused'));

void test('the rest of the props is of each draw, the plan of the first one', () => {
  const kept = keepingPlan();
  const first = kept('loading', { data: emptyPlan('2026-12-03'), strip: 'offline', onRefresh });
  const second = kept('loading', { data: emptyPlan('2026-12-04'), strip: 'refreshFailed', onRefresh });
  assert.deepEqual([first.strip, second.strip, second.data === first.data], ['offline', 'refreshFailed', true]);
});

void test('props with no plan are handed on as they are', () => {
  const props = { onRefresh };
  assert.equal(keepingPlan()('loading', props), props);
});
