// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The strip a person reads when the tasks are old (#128): the vendored GanttApp itself, drawn with the props the page
 * gives it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import type { PulledPlan } from '../../../src/application/ports.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makeDrawn, makeHost, makePageDeps } from '../../drawing.ts';
import { makeShared, plan } from '../../fixtures.ts';

/** What differs from tasks pulled at 19:40 in Kyiv on 3 Dec 2026, opened on the first screen with no strip over them. */
interface Case {
  readonly now: string;
  readonly sync?: PulledPlan['sync'] | null;
  readonly strip?: '' | 'refreshFailed';
  readonly settings?: object;
  readonly screen?: string;
}

const design = await openDesignSystem();

/** The strips a person reads in this case. */
function strips({ now, sync = { timezone: 'Europe/Kyiv' }, strip = '', ...at }: Case): string[] {
  const { window, strips: read } = makeDrawnWindow(design, at.screen);
  const draw = mountPage({ ...makePageDeps(window), clock: () => new Date(now) });
  draw({ plan: { ...plan(), ...(sync && { sync }) }, strip, state: 'ready' }, at.settings ?? {});
  return read();
}

void test('AC1: tasks older than the threshold are told with their day, time and age, whatever zone the browser is in', () => {
  assert.deepEqual(
    [strips({ now: '2026-12-03T22:40:00Z' }), strips({ now: '2026-12-06T17:40:00Z' })],
    [
      ['Jira data from 3 Dec, 19:40, 5 hours ago. The sync has stopped: anything on this page may be out of date.'],
      ['Jira data from 3 Dec, 19:40, 3 days ago. The sync has stopped: anything on this page may be out of date.'],
    ],
  );
});

void test('AC1: the strip is above the content of every screen', () => {
  const screens = ['portfolio', 'people', 'tasks', 'meetings', 'risks', 'charts', 'payments', 'finance'];
  assert.deepEqual(
    screens.map((screen) => strips({ now: '2026-12-04T17:40:00Z', screen }).length),
    [1, 1, 1, 1, 1, 1, 1, 1],
  );
});

void test('AC2, AC6: the reason is in the strip, which stands in place of the failed refresh’s', () => {
  const sync = { timezone: 'Europe/Kyiv', error: 'the access token has expired or was revoked' };
  assert.deepEqual(strips({ now: '2026-12-03T22:40:00Z', sync, strip: 'refreshFailed' }), [
    'Jira data from 3 Dec, 19:40, 5 hours ago. The sync has stopped: anything on this page may be out of date. ' +
      'Last error: the access token has expired or was revoked',
  ]);
});

void test('AC3: the threshold is 4 hours, may be set from 1 to 72, and is one of the shared settings', () => {
  const { GanttSettings } = design;
  const all = { lang: 'en' as const, theme: 'dark' as const, ...makeShared(), staleHours: 12 };
  const { DEFAULTS, BOUNDS } = GanttSettings;
  assert.deepEqual(
    [DEFAULTS.staleHours, BOUNDS.staleHours, 'staleHours' in GanttSettings.shared(all)],
    [4, [1, 72], true],
  );
});

void test("AC3: the workspace's threshold decides: younger tasks show no strip", () => {
  const settings = { ...makeShared(), staleHours: 12 };
  const counts = ['2026-12-04T05:39:00Z', '2026-12-04T06:40:00Z'].map((now) => strips({ now, settings }).length);
  assert.deepEqual([strips({ now: '2026-12-03T21:39:00Z' }), counts], [[], [0, 1]]);
});

void test('AC4: the refresh of the page draws the same opened plan again at once without the last failure', async () => {
  const drawn = makeDrawn();
  const sync = { timezone: 'Europe/Kyiv' };
  const draw = mountPage({
    ...makePageDeps(makeHost(['root'], drawn)),
    onRefresh: () => Promise.resolve({ data: prepare(plan()), sync }),
  });
  const failed = { ...sync, error: 'the tracker did not answer' };
  const opened = { plan: { ...plan(), sync: failed }, strip: '', state: 'ready' } as const;
  draw(opened, null);
  await drawn.props[0]?.onRefresh?.();
  assert.deepEqual(
    drawn.props.map((props) => props.syncError),
    ['the tracker did not answer', null],
  );
});

void test('AC5: with no tracker connected old tasks show no strip', () => {
  assert.deepEqual(strips({ now: '2026-12-31T12:00:00Z', sync: null }), []);
});

void test('AC6: once the tasks are fresh again the failed refresh’s own strip is back', () => {
  assert.deepEqual(strips({ now: '2026-12-03T18:00:00Z', strip: 'refreshFailed' }), [
    'Couldn’t refresh · showing Jira as of 19:40 · Payments as of 19:41. Refresh to try again.',
  ]);
});
