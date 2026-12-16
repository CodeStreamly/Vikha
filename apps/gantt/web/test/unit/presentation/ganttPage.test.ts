// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * GanttApp's props for each state of the page: the plan, the wired actions, and the settings it reads and reports.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttSettingsShape } from '../../../../design-system/index.d.ts';
import { appProps } from '../../../src/presentation/ganttPage.ts';
import type { PropDeps } from '../../../src/presentation/ganttPage.ts';
import { plan, makeShared } from '../../fixtures.ts';

const unused = () => Promise.reject(new Error('unused'));
const kept: unknown[] = [];
/** The page's dependencies on 3 Dec 2026: settings kept in `kept`, every call to the server refused. */
function makeDeps(): PropDeps {
  return {
    today: '2026-12-03',
    onRefresh: unused,
    onSettings: (s) => {
      kept.push(s);
    },
    onPaymentSave: unused,
    onCostSave: unused,
    getRate: unused,
    share: ({ lang: _lang, theme: _theme, ...shared }) => shared,
  };
}

/** Those dependencies, one set for every test, so a test can compare the callbacks the page was handed. */
const deps = makeDeps();

void test('loading: the empty plan, never the sample data', () => {
  const p = appProps('loading', deps, {});
  assert.deepEqual([p.dataState, p.data?.items, p.mirrorAsOf], ['loading', [], null]);
});

void test('ready: the plan, its times, refresh and retry wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.deepEqual([p.dataState, p.mirrorAsOf, p.paymentsAsOf], ['ready', '2026-12-03T19:40', '2026-12-03T19:41']);
  assert.equal(p.onRefresh, deps.onRefresh);
  assert.equal(p.onRetry, deps.onRefresh);
});

void test('money received is recorded through the host: onPaymentSave and getRate wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.equal(p.onPaymentSave, deps.onPaymentSave);
  assert.equal(p.getRate, deps.getRate);
  assert.equal(p.onCostSave, deps.onCostSave);
});

void test('the saved settings go in, and a change goes back through onSettings as its shared part only', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, { lang: 'en', theme: 'dark' });
  assert.deepEqual(p.settings, { lang: 'en', theme: 'dark' });
  const all: GanttSettingsShape = {
    lang: 'en',
    theme: 'dark',
    ...makeShared({ hiddenPeople: ['bot'], priorities: { acme: 100 }, people: { 'dev-1': { hours: 120 } } }),
  };
  p.onSettings?.({ ...all, dark: true });
  const { lang: _l, theme: _t, ...sharedPart } = all;
  assert.deepEqual(kept, [{ ...sharedPart, dark: true }]);
  assert.deepEqual(appProps('loading', deps, {}).settings, {});
});

void test('a server that cannot be reached: GanttApp keeps the settings itself, nothing goes to the server', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, null);
  assert.equal(p.settings, undefined);
  assert.equal(p.onSettings, undefined);
});
