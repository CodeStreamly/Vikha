// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The strip a person reads when the tasks are old (#128, #455, #456): the vendored GanttApp itself, drawn with the
 * props the page gives it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openedAgain } from '../../../src/application/loadPlan.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import type { PulledPlan } from '../../../src/application/ports.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makeDrawn, makeHost, makePageDeps } from '../../drawing.ts';
import { makeShared, makeSync, plan } from '../../fixtures.ts';

/** What differs from tasks pulled at 19:40 in Kyiv on 3 Dec 2026, opened on the first screen with no strip over them. */
interface Case {
  readonly now: string;
  readonly sync?: PulledPlan['sync'] | null;
  readonly strip?: '' | 'refreshFailed';
  readonly settings?: object;
  readonly screen?: string;
  readonly lang?: string;
}

/** When the tasks and the payments were pulled, on the workspace's clock. */
const PULLED = { asOf: '2026-12-03T19:40', paymentsAsOf: '2026-12-03T19:41' };

const design = await openDesignSystem();

/** The strips a person reads in this case. */
function strips({ now, sync = makeSync(), strip = '', ...at }: Case): string[] {
  const { window, strips: read } = makeDrawnWindow(design, at.screen, at.lang);
  const draw = mountPage({ ...makePageDeps(window), clock: () => new Date(now) });
  draw({ plan: { ...plan(), ...PULLED, ...(sync && { sync }) }, strip, state: 'ready' }, at.settings ?? {});
  return read();
}

void test('AC1: tasks older than the threshold are told with their day, time and age, whatever zone the browser is in', () => {
  const said = ['2026-12-03T22:40:00Z', '2026-12-06T17:40:00Z'].flatMap((now) => strips({ now }));
  assert.deepEqual(
    said.map((text) => /(Acme board).+(3 Dec, 19:40), (\d+ [a-z]+) ago/u.exec(text)?.slice(1)),
    [
      ['Acme board', '3 Dec, 19:40', '5 hours'],
      ['Acme board', '3 Dec, 19:40', '3 days'],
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
  const sync = makeSync({ failure: 'silent', error: 'the tracker did not answer' });
  const now = '2026-12-03T22:40:00Z';
  const [stale = ''] = strips({ now });
  const [failed = '', ...others] = strips({ now, sync, strip: 'refreshFailed' });
  assert.deepEqual([failed.startsWith(`${stale} `), others], [true, []]);
});

void test('#456 AC1, AC2: the kind is said in the person’s language; one with no text of its own, in the server’s words', () => {
  const now = '2026-12-03T22:40:00Z';
  const other = makeSync({ error: 'the tracker is being moved' });
  const known = makeSync({ error: 'the tracker is being moved', failure: 'busy' });
  const said = (sync: PulledPlan['sync'], lang: string): string => strips({ now, sync, lang }).join();
  assert.deepEqual(
    [other, known].map((sync) => said(sync, 'uk').includes('the tracker is being moved')),
    [true, false],
  );
  assert.equal(new Set([said(known, 'uk'), said(known, 'en'), said(makeSync(), 'uk')]).size, 3);
});

void test('#455: the strip shows from the very minute the tasks are as old as the threshold', () => {
  const minutes = ['2026-12-03T21:39:00Z', '2026-12-03T21:40:00Z'];
  assert.deepEqual(
    minutes.map((now) => strips({ now }).length),
    [0, 1],
  );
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
  const counts = ['2026-12-04T05:39:00Z', '2026-12-04T05:40:00Z'].map((now) => strips({ now, settings }).length);
  assert.deepEqual(counts, [0, 1]);
});

void test('AC4: the refresh of the page draws the same opened plan again at once without the last failure', async () => {
  const drawn = makeDrawn();
  const sync = makeSync();
  const draw = mountPage({
    ...makePageDeps(makeHost(['root'], drawn)),
    onRefresh: () => Promise.resolve({ data: prepare(plan()), sync }),
  });
  const failed = { ...sync, failure: 'silent' as const, error: 'the tracker did not answer' };
  const opened = { plan: { ...plan(), sync: failed }, strip: '', state: 'ready' } as const;
  draw(opened, null);
  await drawn.props[0]?.onRefresh?.();
  assert.deepEqual(
    drawn.props.map((props) => props.syncError),
    [{ kind: 'silent', message: 'the tracker did not answer' }, null],
  );
});

void test('the strip goes, and stays gone, once a beat tells that the same tasks were read since', () => {
  const { window, strips: read } = makeDrawnWindow(design);
  const draw = mountPage({ ...makePageDeps(window), clock: () => new Date('2026-12-04T07:10:00Z') });
  const opened = { plan: { ...plan(), ...PULLED, sync: makeSync() }, strip: '', state: 'ready' } as const;
  draw(opened, {});
  const counts = [read().length];
  const later = openedAgain(opened, { ...opened.plan, asOf: '2026-12-04T09:05' });
  for (const shown of [later, later]) {
    draw(shown, {});
    counts.push(read().length);
  }
  assert.deepEqual(counts, [1, 0, 0]);
});

void test('AC5: with no tracker connected old tasks show no strip', () => {
  assert.deepEqual(strips({ now: '2026-12-31T12:00:00Z', sync: null }), []);
});

void test('AC6: once the tasks are fresh again the failed refresh’s own strip is back', () => {
  const said = strips({ now: '2026-12-03T18:00:00Z', strip: 'refreshFailed' });
  assert.deepEqual(
    said.map((text) => /(Acme board).+(19:40).+(19:41)/u.exec(text)?.slice(1)),
    [['Acme board', '19:40', '19:41']],
  );
});
