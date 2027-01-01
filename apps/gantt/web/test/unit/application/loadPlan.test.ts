// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Opening and refreshing the chart: the new plan, the last plan when the pull fails, and the empty and error states.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NotConnectedError, ServerFailureError } from '../../../src/application/ports.ts';
import { open, openedAgain, refresh } from '../../../src/application/loadPlan.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { makeSync, plan, reporter, source } from '../../fixtures.ts';
import { PROJECT } from '../../ownTasks.ts';

void test('open pulls Jira and shows the new plan', async () => {
  const s = source(plan(), new Error('unused'));
  const reported = reporter();
  const r = await open(s, reported);
  assert.deepEqual([r.state, r.strip, s.calls, reported.reports], ['ready', '', ['refresh'], []]);
});

void test('a failed pull shows the last plan with «refreshFailed», and the failure is reported', async () => {
  const [reported, last] = [reporter(), plan()];
  const r = await open(source(new Error('Jira down'), last), reported);
  assert.deepEqual([r.state, r.strip, r.plan], ['ready', 'refreshFailed', last]);
  assert.deepEqual(reported.reports, [['Jira down', { action: 'refresh the plan' }]]);
});

void test('with no tracker connected, open shows the last plan with no strip, and nothing is reported', async () => {
  const [reported, last] = [reporter(), plan()];
  const r = await open(source(new NotConnectedError('No tracker account'), last), reported);
  assert.deepEqual([r.state, r.strip, r.plan, r.connected, reported.reports], ['ready', '', last, false, []]);
});

void test('#378: only a pull that found no tracker says none is connected, the error state too', async () => {
  const none = new NotConnectedError('No tracker account');
  const opened = await Promise.all([
    open(source(plan(), new Error('unused')), reporter()),
    open(source(new Error('Jira down'), plan()), reporter()),
    open(source(none, new Error('no server')), reporter()),
  ]);
  assert.deepEqual(
    opened.map((r) => [r.state, r.connected]),
    [
      ['ready', undefined],
      ['ready', undefined],
      ['error', false],
    ],
  );
});

void test('#268: with no tracker connected refresh brings the plan as it is kept now, and says that none is', async () => {
  const [none, kept] = [new NotConnectedError('No tracker account'), plan([])];
  const from = source(none, kept);
  assert.deepEqual(await refresh(from), { data: prepare(kept), notConnected: true });
  assert.deepEqual(from.calls, ['refresh', 'last']);
});

void test('with no tracker connected and the kept plan out of reach refresh rejects as a failed one', async () => {
  const away = new Error('no server');
  await assert.rejects(refresh(source(new NotConnectedError('No tracker account'), away)), away);
});

void test('a refresh that failed asks for no kept plan: GanttApp keeps the one it has', async () => {
  const from = source(new Error('Jira down'), plan());
  await assert.rejects(refresh(from), /Jira down/u);
  assert.deepEqual(from.calls, ['refresh']);
});

void test('an empty plan is the empty state, not an error', async () => {
  const r = await open(source(plan([]), plan([])), reporter());
  assert.equal(r.state, 'empty');
});

void test('a plan with no task is ready once a project is made in Vikha, for its first task to be made in', async () => {
  const plans = [true, false].map((own) => ({ ...plan([]), projects: [{ ...PROJECT, own }] }));
  const opened = await Promise.all(plans.map((one) => open(source(one, one), reporter())));
  assert.deepEqual(
    opened.map(({ state }) => state),
    ['ready', 'empty'],
  );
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

void test("AC7: the error state carries the failed pull's request code", async () => {
  const pull = new ServerFailureError('Internal error', 'req-7f3a');
  const r = await open(source(pull, new Error('no server')), reporter());
  assert.deepEqual(r, { plan: null, strip: '', state: 'error', code: 'req-7f3a', kind: null });
});

void test('#769: the error state carries the kind of a pull that found the database away', async () => {
  const pull = new ServerFailureError('Not reached', 'req-8', 'database-away');
  const r = await open(source(pull, new Error('no server')), reporter());
  assert.deepEqual(r, { plan: null, strip: '', state: 'error', code: 'req-8', kind: 'database-away' });
});

void test('AC7: a pull that fails with no request code gives the error state no code', async () => {
  const r = await open(source(new Error('offline'), new Error('no server')), reporter());
  assert.deepEqual(r, { plan: null, strip: '', state: 'error', code: null, kind: null });
});

void test('refresh hands GanttApp the new plan with its times inside it, in data.asOf and data.paymentsAsOf', async () => {
  const pulled = plan();
  const r = await refresh(source(pulled, new Error('unused')));
  assert.deepEqual(
    [r.mirrorAsOf, r.data.asOf, r.data.paymentsAsOf, Object.keys(r.data.byKey)],
    [undefined, pulled.asOf, pulled.paymentsAsOf, ['DEMO-1', 'DEMO-2']],
  );
});

void test('refresh rejects when the pull fails, so GanttApp keeps the older plan', async () => {
  await assert.rejects(refresh(source(new Error('Jira down'), plan())), /Jira down/);
});

void test('a plan read again keeps «refreshFailed» and «no tracker» while nobody pulled, and drops them once one did', () => {
  const before = { plan: plan(), strip: 'refreshFailed', state: 'ready', connected: false } as const;
  const notPulled = { ...plan(['DEMO-3']), asOf: before.plan.asOf };
  const pulled = { ...plan([]), asOf: '2026-12-03T20:00' };
  assert.deepEqual(
    [openedAgain(before, notPulled), openedAgain(before, pulled)],
    [
      { ...before, plan: notPulled },
      { plan: pulled, strip: '', state: 'empty' },
    ],
  );
});

void test('a page that opened with an error shows the plan once there is one, still with no tracker if it had none', () => {
  const [failed, read] = [{ plan: null, strip: '', state: 'error', code: null } as const, plan()];
  assert.deepEqual(
    [openedAgain(failed, read), openedAgain({ ...failed, connected: false }, read)],
    [
      { plan: read, strip: '', state: 'ready' },
      { plan: read, strip: '', state: 'ready', connected: false },
    ],
  );
});

void test('AC4, #455: a refresh says how the pulls go now, on the plan it brings and beside it, or says nothing', async () => {
  const unused = new Error('unused');
  const fresh = await refresh(source({ ...plan(), sync: makeSync() }, unused));
  const silent = await refresh(source(plan(), unused));
  const zone = makeSync();
  assert.deepEqual([fresh.sync, fresh.data.sync, 'sync' in silent, 'sync' in silent.data], [zone, zone, false, false]);
});
