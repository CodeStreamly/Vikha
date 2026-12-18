// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Opening and refreshing the chart: the new plan, the last plan when the pull fails, and the empty and error states.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NotConnectedError } from '../../../src/application/ports.ts';
import { open, refresh } from '../../../src/application/loadPlan.ts';
import { plan, reporter, source } from '../../fixtures.ts';

void test('open pulls Jira and shows the new plan', async () => {
  const s = source(plan(), new Error('unused'));
  const reported = reporter();
  const r = await open(s, reported);
  assert.deepEqual([r.state, r.strip, s.calls, reported.reports], ['ready', '', ['refresh'], []]);
});

void test('a failed pull shows the last plan with «refreshFailed», and the failure is reported', async () => {
  const reported = reporter();
  const r = await open(source(new Error('Jira down'), plan()), reported);
  assert.deepEqual([r.state, r.strip, r.plan?.asOf], ['ready', 'refreshFailed', '2026-12-03T19:40']);
  assert.deepEqual(reported.reports, [['Jira down', { action: 'refresh the plan' }]]);
});

void test('with no tracker connected, open shows the last plan with no strip, and nothing is reported', async () => {
  const reported = reporter();
  const r = await open(source(new NotConnectedError('No tracker account'), plan()), reported);
  assert.deepEqual([r.state, r.strip, r.plan?.asOf, reported.reports], ['ready', '', '2026-12-03T19:40', []]);
});

void test('an empty plan is the empty state, not an error', async () => {
  const r = await open(source(plan([]), plan([])), reporter());
  assert.equal(r.state, 'empty');
});

void test('with no server at all, the error state, and both failures are reported', async () => {
  const reported = reporter();
  const r = await open(source(new Error('offline'), new Error('no server')), reported);
  assert.deepEqual([r.state, r.plan], ['error', null]);
  assert.deepEqual(reported.reports, [
    ['offline', { action: 'refresh the plan' }],
    ['no server', { action: 'read the last plan' }],
  ]);
});

void test('refresh hands GanttApp the new plan with its times inside it, in data.asOf and data.paymentsAsOf', async () => {
  const r = await refresh(source(plan(), new Error('unused')));
  assert.deepEqual(
    [r.mirrorAsOf, r.data.asOf, r.data.paymentsAsOf, Object.keys(r.data.byKey)],
    [undefined, '2026-12-03T19:40', '2026-12-03T19:41', ['DEMO-1', 'DEMO-2']],
  );
});

void test('refresh rejects when the pull fails, so GanttApp keeps the older plan', async () => {
  await assert.rejects(refresh(source(new Error('Jira down'), plan())), /Jira down/);
});
