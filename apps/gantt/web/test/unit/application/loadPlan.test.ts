/**
 * Opening and refreshing the chart: the new plan, the last plan when the pull fails, and the empty and error states.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, refresh } from '../../../src/application/loadPlan.ts';
import { plan, source } from '../../fixtures.ts';

void test('open pulls Jira and shows the new plan', async () => {
  const s = source(plan(), new Error('unused'));
  const r = await open(s);
  assert.deepEqual([r.state, r.strip, s.calls], ['ready', '', ['refresh']]);
});

void test('a failed pull shows the last plan with «refreshFailed»', async () => {
  const r = await open(source(new Error('Jira down'), plan()));
  assert.deepEqual([r.state, r.strip, r.plan?.asOf], ['ready', 'refreshFailed', '2026-12-03T19:40']);
});

void test('an empty plan is the empty state, not an error', async () => {
  const r = await open(source(plan([]), plan([])));
  assert.equal(r.state, 'empty');
});

void test('with no server at all, the error state', async () => {
  const r = await open(source(new Error('offline'), new Error('offline')));
  assert.deepEqual([r.state, r.plan], ['error', null]);
});

void test('refresh hands GanttApp the new plan with its times inside it, in data.asOf and data.paymentsAsOf', async () => {
  const r = await refresh(source(plan(), new Error('unused')));
  assert.deepEqual(
    [r.mirrorAsOf, r.data.asOf, r.data.paymentsAsOf, Object.keys(r.data.byKey)],
    [undefined, '2026-12-03T19:40', '2026-12-03T19:41', ['CR-1', 'CR-2']],
  );
});

void test('refresh rejects when the pull fails, so GanttApp keeps the older plan', async () => {
  await assert.rejects(refresh(source(new Error('Jira down'), plan())), /Jira down/);
});
