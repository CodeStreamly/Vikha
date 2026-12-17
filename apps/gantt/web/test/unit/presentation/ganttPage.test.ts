// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * GanttApp's props for each state of the page: the plan, the wired actions, and the settings it reads and reports.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReactElement } from 'react';
import type { GanttAppProps, GanttSettingsShape } from '../../../../design-system/index.d.ts';
import { appProps, mountPage } from '../../../src/presentation/ganttPage.ts';
import { staleNotice } from '../../../src/presentation/notice.ts';
import type { Notice, ToastProps } from '../../../src/presentation/notice.ts';
import type { Host, PropDeps } from '../../../src/presentation/ganttPage.ts';
import { versionProps } from '../../../src/presentation/versionProps.ts';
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

/** What a page drew: every root it made, the props of every GanttApp and every Toast it drew. */
interface Drawn {
  readonly roots: object[];
  readonly props: GanttAppProps[];
  readonly toasts: ToastProps[];
}

/** Nothing drawn yet. */
function makeDrawn(): Drawn {
  return { roots: [], props: [], toasts: [] };
}

/** A window for the page with the elements named in `ids`, what it draws written to `drawn`. */
function makeHost(ids: readonly string[], drawn: Drawn): Host {
  const ganttApp = (props: GanttAppProps): ReactElement => {
    drawn.props.push(props);
    return { type: 'GanttApp', props, key: null };
  };
  const toast = (props: ToastProps): ReactElement => {
    drawn.toasts.push(props);
    return { type: 'Toast', props, key: null };
  };
  return {
    document: { getElementById: (id) => (ids.includes(id) ? { id } : null) },
    React: { createElement: (type, props) => type(props) },
    ReactDOM: {
      createRoot: (host) => {
        drawn.roots.push(host);
        return { render: () => undefined };
      },
    },
    Vikha: {
      GanttApp: ganttApp,
      Toast: toast,
      GanttSettings: { shared: ({ lang: _lang, theme: _theme, ...shared }) => shared },
    },
  };
}

/** The version the page shows: 0.8.0 from the server and the page, nothing to offer. */
const version = versionProps(null, '0.8.0', () => undefined);

/** The page's dependencies with a window, each settings change it hears written to `heard`. */
function makePageDeps(window: Host, heard: unknown[] = []): Parameters<typeof mountPage>[0] {
  return {
    ...deps,
    onSettings: (s) => heard.push(s),
    window,
    versionProps: () => version,
    notice: () => null,
    onNoticeDone: () => undefined,
  };
}

/** Both elements the page mounts into. */
const PAGE = ['root', 'notice'];

void test('a page without #root or #notice is refused before anything is drawn', () => {
  const drawn = makeDrawn();
  assert.throws(() => mountPage(makePageDeps(makeHost(['notice'], drawn))), /The page has no #root/u);
  assert.throws(() => mountPage(makePageDeps(makeHost(['root'], drawn))), /The page has no #notice/u);
  assert.deepEqual(drawn, makeDrawn());
});

void test('the Toast is drawn into #notice with each state: none, then the note, closed through onNoticeDone', () => {
  const drawn = makeDrawn();
  const shown: { note: Notice | null } = { note: null };
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    notice: () => shown.note,
    onNoticeDone: () => {
      shown.note = null;
    },
  });
  draw('loading', {});
  shown.note = staleNotice(1, 'The settings changed since this page read them', () => undefined);
  draw('loading', {});
  drawn.toasts[1]?.onDone();
  draw('loading', {});
  assert.deepEqual(drawn.roots, [{ id: 'root' }, { id: 'notice' }]);
  assert.deepEqual(
    drawn.toasts.map((p) => p.toast?.text ?? null),
    [null, 'The settings changed since this page read them', null],
  );
});

void test('a stale save is a failure note that stays, with Reload doing the reload it is given', () => {
  const reloads: string[] = [];
  const note = staleNotice(2, 'This payment changed', () => reloads.push('reloaded'));
  note.action?.run();
  assert.deepEqual(
    [note.id, note.text, note.kind, note.action?.label, reloads],
    [2, 'This payment changed', 'failed', 'Reload', ['reloaded']],
  );
});

void test('GanttApp is mounted once into #root and drawn again with each state, the version beside the plan', () => {
  const drawn = makeDrawn();
  const heard: unknown[] = [];
  const draw = mountPage(makePageDeps(makeHost(PAGE, drawn), heard));
  draw('loading', {});
  draw({ plan: plan(), strip: '', state: 'ready' }, null);
  assert.deepEqual(drawn.roots, [{ id: 'root' }, { id: 'notice' }]);
  assert.deepEqual(
    drawn.props.map((p) => [p.dataState, p.version === version.version]),
    [
      ['loading', true],
      ['ready', true],
    ],
  );
  drawn.props[0]?.onSettings?.({ lang: 'en', theme: 'dark', dark: true, ...makeShared({ hiddenPeople: ['bot'] }) });
  assert.deepEqual(heard, [{ ...makeShared({ hiddenPeople: ['bot'] }), dark: true }]);
});
