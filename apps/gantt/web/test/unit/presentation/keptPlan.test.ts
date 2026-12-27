// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The plan each draw hands GanttApp: the same object while the page shows the same opened plan, props with none as they are. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Opened, Refreshed } from '../../../src/application/loadPlan.ts';
import { emptyPlan } from '../../../src/domain/plan.ts';
import { heardBy, keepingPlan } from '../../../src/presentation/keptPlan.ts';
import { plan } from '../../fixtures.ts';

const onRefresh = (): Promise<never> => Promise.reject(new Error('unused'));

/** What hears of each plan shown, as `loading` or the plan's day. */
function makeHearing(): { readonly heard: string[]; readonly show: (opened: Opened | 'loading') => void } {
  const heard: string[] = [];
  return { heard, show: (opened) => heard.push(opened === 'loading' ? opened : (opened.plan?.today ?? 'no plan')) };
}

void test('the rest of the props is of each draw, the plan of the first one', () => {
  const kept = keepingPlan([makeHearing()]);
  const first = kept('loading', { data: emptyPlan('2026-12-03'), strip: 'offline', onRefresh });
  const second = kept('loading', { data: emptyPlan('2026-12-04'), strip: 'refreshFailed', onRefresh });
  assert.deepEqual([first.strip, second.strip, second.data === first.data], ['offline', 'refreshFailed', true]);
});

void test('props with no plan are handed on as they are', () => {
  const props = { onRefresh };
  assert.equal(keepingPlan([makeHearing()])('loading', props), props);
});

void test('a plan is heard of once however many times it is drawn, and each plan opened after it', () => {
  const hearing = makeHearing();
  const kept = keepingPlan([hearing]);
  const [first, second] = ['2026-12-03', '2026-12-04'].map((today): Opened => ({
    plan: { ...plan([]), today },
    strip: '',
    state: 'empty',
  }));
  for (const opened of ['loading', first, first, second] as const) kept(opened ?? 'loading', {});
  assert.deepEqual(hearing.heard, ['loading', '2026-12-03', '2026-12-04']);
});

void test('a refresh is heard by each that hears refreshes, one that hears only what is drawn left out', async () => {
  const refreshed = { data: { ...emptyPlan('2026-12-03'), byKey: {} } };
  const heard: string[] = [];
  const hearer = {
    refreshed: (pulling: Promise<Refreshed>): Promise<Refreshed> => {
      heard.push('heard');
      return pulling;
    },
  };
  const read = (): Promise<Refreshed> => {
    heard.push('read');
    return Promise.resolve(refreshed);
  };
  assert.equal(await heardBy([{}, hearer], read)(), refreshed);
  assert.deepEqual(heard, ['read', 'heard']);
});
