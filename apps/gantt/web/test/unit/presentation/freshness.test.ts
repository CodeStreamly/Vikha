// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What GanttApp is told of how fresh the tasks are (#128): as the plan opened, a refresh since it, and the next plan. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Opened, Refreshed } from '../../../src/application/loadPlan.ts';
import type { PulledPlan } from '../../../src/application/ports.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { watchingFreshness } from '../../../src/presentation/freshness.ts';
import { makeSync, plan } from '../../fixtures.ts';

/** The page opened on the last plan, whose pulls go this way. */
function makeOpened(sync?: PulledPlan['sync']): Opened {
  return { plan: { ...plan(), ...(sync && { sync }) }, strip: 'refreshFailed', state: 'ready' };
}

/** How the pulls go after a failure. */
const FAILED = makeSync({ failure: 'signIn', error: 'the access token has expired or was revoked' });

/** The same failure as GanttApp is told it. */
const WHY = { kind: 'signIn', message: 'the access token has expired or was revoked' };

/** The watch at 20:00 UTC on 3 Dec 2026, and a refresh through it that brings this. */
function makeWatch() {
  const watch = watchingFreshness(() => new Date('2026-12-03T20:00:00Z'));
  const refresh = (sync?: PulledPlan['sync']): Promise<Refreshed> =>
    watch.refreshing(() => Promise.resolve({ data: prepare(plan()), ...(sync && { sync }) }))();
  return { props: watch.props, refreshing: watch.refreshing, refresh };
}

void test("AC1: the time now is on the clock the plan's times are written by, whatever zone the viewer is in", () => {
  const { props } = makeWatch();
  assert.deepEqual(
    ['Europe/Kyiv', 'America/New_York'].map((timezone) => props(makeOpened(makeSync({ timezone }))).now),
    ['2026-12-03T22:00', '2026-12-03T15:00'],
  );
});

void test('#307: GanttApp is handed the name the workspace’s people call the source by, whatever it is', () => {
  const { props } = makeWatch();
  assert.deepEqual(
    ['Acme board', 'Lumen tasks'].map((source) => props(makeOpened(makeSync({ source }))).taskSource),
    ['Acme board', 'Lumen tasks'],
  );
});

void test('AC2: the kind of the last failure goes to GanttApp with the server’s words; none is null', () => {
  const { props } = makeWatch();
  const unsorted = makeSync({ error: 'the tracker did not answer' });
  assert.deepEqual(
    [FAILED, unsorted, makeSync()].map((sync) => props(makeOpened(sync)).syncError),
    [WHY, 'the tracker did not answer', null],
  );
});

void test('#410: a pull that read some of the chosen projects goes to GanttApp by its kind, whether or not it names them', () => {
  const { props } = makeWatch();
  const partly = [makeSync({ failure: 'part', error: 'could not read ACME' }), makeSync({ failure: 'part' })];
  assert.deepEqual(
    partly.map((sync) => props(makeOpened(sync)).syncError),
    [
      { kind: 'part', message: 'could not read ACME' },
      { kind: 'part', message: null },
    ],
  );
});

void test('AC4: a refresh that brings fresh data takes the reason away on the next draw; one that fails keeps it', async () => {
  const { props, refresh, refreshing } = makeWatch();
  const opened = makeOpened(FAILED);
  props(opened);
  await assert.rejects(refreshing(() => Promise.reject(new Error('Tracker down')))(), /Tracker down/u);
  const afterFailure = props(opened).syncError;
  await refresh(makeSync());
  assert.deepEqual([afterFailure, props(opened).syncError, props(opened).syncError], [WHY, null, null]);
});

void test('AC4: a plan opened again after a refresh is the newer word: its failure is told', async () => {
  const { props, refresh } = makeWatch();
  props(makeOpened(FAILED));
  await refresh(makeSync());
  const later = makeOpened(makeSync({ error: 'the tracker did not answer' }));
  assert.equal(props(later).syncError, 'the tracker did not answer');
});

void test('AC5: with no tracker, while loading and with no plan, GanttApp is told no time, so nothing is stale', () => {
  const { props } = makeWatch();
  const error: Opened = { plan: null, strip: '', state: 'error', code: null };
  assert.deepEqual([props(makeOpened()), props('loading'), props(error)], [{}, {}, {}]);
});
